import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--url' && argv[i + 1]) {
      args.url = argv[i + 1];
      i += 1;
    } else if (token === '--out' && argv[i + 1]) {
      args.outDir = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

export async function runSmoke({ url, outDir }) {
  if (!url) {
    throw new Error('Missing required option: --url');
  }
  if (!outDir) {
    throw new Error('Missing required option: --out');
  }

  fs.mkdirSync(outDir, { recursive: true });

  const consoleErrors = [];
  const pageErrors = [];
  const errors = [];
  const checks = {};
  const snapshots = {};

  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
    });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err?.stack || err?.message || String(err));
    });

    await page.goto(url, { waitUntil: 'networkidle', timeout: 15000 });

    // 1. Check window.__TGF__ contract
    await page.waitForFunction(() => Boolean(window.__TGF__), null, { timeout: 10000 });
    const contractCheck = await page.evaluate(() => {
      const handle = window.__TGF__;
      if (!handle) return { ok: false, missing: ['window.__TGF__'] };
      const required = ['getState', 'start', 'restart', 'setMuted', 'setSeed'];
      const missing = required.filter((name) => typeof handle[name] !== 'function');
      return { ok: missing.length === 0, missing };
    });
    checks.contract = contractCheck.ok;
    if (!contractCheck.ok) {
      errors.push(`Missing __TGF__ methods: ${contractCheck.missing.join(', ')}`);
    }

    snapshots.initial = await page.evaluate(() => window.__TGF__.getState());

    // 2. Capture title screenshot
    const titleShotPath = path.join(outDir, '01-title.png');
    await page.screenshot({ path: titleShotPath });
    checks.titleScreenshot = fs.existsSync(titleShotPath);

    // 3. Check persistent mute button [data-tgf-mute] (NG-01)
    const muteButton = page.locator('[data-tgf-mute]');
    const muteVisible = await muteButton.isVisible();
    checks.muteButtonVisible = muteVisible;
    if (!muteVisible) {
      errors.push('Persistent mute button [data-tgf-mute] is not visible (NG-01 violation).');
    } else {
      const beforeMute = await page.evaluate(() => window.__TGF__.getState().muted);
      await muteButton.click();
      const afterMuteToggle1 = await page.evaluate(() => window.__TGF__.getState().muted);
      await muteButton.click();
      const afterMuteToggle2 = await page.evaluate(() => window.__TGF__.getState().muted);

      const muteOk = afterMuteToggle1 === !beforeMute && afterMuteToggle2 === beforeMute;
      checks.muteToggle = muteOk;
      if (!muteOk) {
        errors.push(
          `Mute toggle failed: before=${beforeMute}, after1=${afterMuteToggle1}, after2=${afterMuteToggle2}`,
        );
      }
    }

    // 4. Start game via [data-tgf-start] or window.__TGF__.start()
    const startButton = page.locator('[data-tgf-start]');
    if (await startButton.isVisible()) {
      await startButton.click();
    } else {
      await page.evaluate(() => window.__TGF__.start());
    }

    await page.waitForFunction(
      () => window.__TGF__?.getState().phase === 'playing',
      null,
      { timeout: 5000 },
    );
    const startState = await page.evaluate(() => window.__TGF__.getState());
    checks.startTransition = startState.phase === 'playing';
    if (!checks.startTransition) {
      errors.push(`Expected phase 'playing' after start, got '${startState.phase}'`);
    }

    // 5. Execute recommended actions (or fallback inputs) and verify elapsedMs + canvas rendering
    const actions = await page.evaluate(() => {
      const recommended = window.__TGF__?.getRecommendedActions?.();
      if (Array.isArray(recommended) && recommended.length > 0) {
        return recommended;
      }
      return [
        { type: 'wait', durationMs: 220 },
        { type: 'key', code: 'Space' },
        { type: 'wait', durationMs: 220 },
        { type: 'key', code: 'ArrowLeft' },
        { type: 'wait', durationMs: 220 },
        { type: 'key', code: 'ArrowRight' },
        { type: 'wait', durationMs: 220 },
      ];
    });

    for (const action of actions) {
      if (action.type === 'wait') {
        await page.waitForTimeout(action.durationMs ?? 150);
      } else if (action.type === 'key') {
        const targetKey = action.code || action.key || 'Space';
        await page.keyboard.press(targetKey);
      } else if (action.type === 'click' && action.selector) {
        await page.locator(action.selector).click();
      }
    }

    const afterPlayState = await page.evaluate(() => window.__TGF__.getState());
    snapshots.afterPlay = afterPlayState;
    checks.elapsedIncreased = afterPlayState.elapsedMs > startState.elapsedMs;
    if (!checks.elapsedIncreased) {
      errors.push(
        `elapsedMs did not increase during play: start=${startState.elapsedMs}, after=${afterPlayState.elapsedMs}`,
      );
    }

    const canvasCheck = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      if (!canvas) return { ok: false, reason: 'No <canvas> element found' };
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return { ok: false, reason: `Canvas has zero size: ${rect.width}x${rect.height}` };
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return { ok: true, width: rect.width, height: rect.height, sampled: false };
      }
      const w = canvas.width;
      const h = canvas.height;
      const stepX = Math.max(1, Math.floor(w / 16));
      const stepY = Math.max(1, Math.floor(h / 16));
      const colors = new Set();
      let nonZeroAlpha = 0;
      const data = ctx.getImageData(0, 0, w, h).data;
      for (let y = 0; y < h; y += stepY) {
        for (let x = 0; x < w; x += stepX) {
          const idx = (y * w + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const a = data[idx + 3];
          if (a > 0) nonZeroAlpha += 1;
          colors.add(`${r},${g},${b},${a}`);
        }
      }
      const ok = nonZeroAlpha > 0 && colors.size > 1;
      return {
        ok,
        width: rect.width,
        height: rect.height,
        nonZeroAlpha,
        distinctColors: colors.size,
        reason: ok ? undefined : `Canvas appears blank or uniform (distinctColors=${colors.size})`,
      };
    });
    checks.canvasRendered = canvasCheck.ok;
    if (!canvasCheck.ok) {
      errors.push(canvasCheck.reason || 'Canvas rendering check failed');
    }

    // 6. Capture playing screenshot
    const playingShotPath = path.join(outDir, '02-playing.png');
    await page.screenshot({ path: playingShotPath });
    checks.playingScreenshot = fs.existsSync(playingShotPath);

    // 7. Verify restart()
    await page.evaluate(() => window.__TGF__.restart());
    const afterRestartState = await page.evaluate(() => window.__TGF__.getState());
    snapshots.afterRestart = afterRestartState;
    const restartOk =
      afterRestartState &&
      typeof afterRestartState.phase === 'string' &&
      afterRestartState.score === 0;
    checks.restart = restartOk;
    if (!restartOk) {
      errors.push(`restart() did not reset score/state cleanly: ${JSON.stringify(afterRestartState)}`);
    }
  } catch (err) {
    errors.push(err?.stack || err?.message || String(err));
  } finally {
    if (browser) {
      await browser.close();
    }
  }

  if (consoleErrors.length > 0) {
    errors.push(`Console errors detected (${consoleErrors.length}): ${consoleErrors.join(' | ')}`);
  }
  if (pageErrors.length > 0) {
    errors.push(`Page errors detected (${pageErrors.length}): ${pageErrors.join(' | ')}`);
  }

  const ok = errors.length === 0;
  return {
    ok,
    url,
    outDir,
    checks,
    consoleErrors,
    pageErrors,
    errors,
    snapshots,
  };
}

const isCli =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCli) {
  const { url, outDir } = parseArgs(process.argv.slice(2));
  try {
    const result = await runSmoke({ url, outDir });
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.ok ? 0 : 1);
  } catch (err) {
    console.error(err?.stack || err?.message || String(err));
    process.exit(1);
  }
}
