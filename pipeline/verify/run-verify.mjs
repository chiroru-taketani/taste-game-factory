import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runSmoke } from './playwright-smoke.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..', '..');

function parseArgs(argv) {
  let gamePath = null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--game' && argv[i + 1]) {
      gamePath = argv[i + 1];
      i += 1;
    }
  }
  return { gamePath };
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

async function waitForHttpReady(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server not ready yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Preview server did not respond within ${timeoutMs}ms: ${url}`);
}

async function stopChildProcess(child) {
  if (!child || child.killed || child.exitCode !== null) return;
  child.kill('SIGTERM');
  const exited = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 2000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
  if (!exited && child.exitCode === null) {
    child.kill('SIGKILL');
  }
}

function runNpmScript(gameDir, scriptName) {
  console.log(`\n[Gate A] Running "npm run ${scriptName}" in ${gameDir}...`);
  const res = spawnSync('npm', ['run', scriptName], {
    cwd: gameDir,
    stdio: 'inherit',
    shell: false,
  });
  return {
    script: scriptName,
    ok: res.status === 0,
    exitCode: res.status ?? 1,
  };
}

async function main() {
  const { gamePath } = parseArgs(process.argv.slice(2));
  if (!gamePath) {
    console.error('Usage: node pipeline/verify/run-verify.mjs --game <relative-path>');
    process.exit(1);
  }

  const gameDir = path.resolve(rootDir, gamePath);
  if (!fs.existsSync(gameDir)) {
    console.error(`Game directory not found: ${gameDir}`);
    process.exit(1);
  }

  const gameName = path.basename(gameDir);
  const outDir = path.resolve(rootDir, 'artifacts', 'verify', gameName);
  fs.mkdirSync(outDir, { recursive: true });

  const gateA = [];
  for (const script of ['typecheck', 'test', 'build']) {
    const step = runNpmScript(gameDir, script);
    gateA.push(step);
    if (!step.ok) {
      const report = {
        game: gamePath,
        gameName,
        ok: false,
        gateA,
        gateB: null,
        timestamp: new Date().toISOString(),
      };
      fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(report, null, 2));
      console.error(`\n[Gate A FAILED] "${script}" exited with code ${step.exitCode}`);
      process.exit(1);
    }
  }

  console.log('\n[Gate B] Starting preview server and running Playwright smoke test...');
  const port = await getFreePort();
  const previewUrl = `http://127.0.0.1:${port}`;
  const previewLogs = [];

  const previewProc = spawn(
    'npm',
    ['run', 'preview', '--', '--port', String(port), '--strictPort', '--host', '127.0.0.1'],
    {
      cwd: gameDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    },
  );

  previewProc.stdout.on('data', (chunk) => previewLogs.push(chunk.toString()));
  previewProc.stderr.on('data', (chunk) => previewLogs.push(chunk.toString()));

  let gateB;
  try {
    await waitForHttpReady(previewUrl);
    gateB = await runSmoke({ url: previewUrl, outDir });
  } finally {
    await stopChildProcess(previewProc);
  }

  const overallOk = gateA.every((s) => s.ok) && Boolean(gateB?.ok);
  const report = {
    game: gamePath,
    gameName,
    ok: overallOk,
    gateA,
    gateB,
    timestamp: new Date().toISOString(),
  };

  const resultPath = path.join(outDir, 'result.json');
  fs.writeFileSync(resultPath, JSON.stringify(report, null, 2));

  console.log('\n=== Verification Summary ===');
  console.log(`Game:   ${gamePath}`);
  console.log(`Gate A: ${gateA.map((s) => `${s.script}=${s.ok ? 'PASS' : 'FAIL'}`).join(', ')}`);
  console.log(`Gate B: ${gateB?.ok ? 'PASS' : 'FAIL'} (consoleErrors=${gateB?.consoleErrors?.length ?? 'N/A'}, pageErrors=${gateB?.pageErrors?.length ?? 'N/A'})`);
  console.log(`Output: ${outDir}`);

  if (!overallOk) {
    console.error('\n[Gate B FAILED] Errors:');
    for (const err of gateB?.errors ?? []) {
      console.error(`- ${err}`);
    }
    if (previewLogs.length > 0) {
      console.error('\nPreview server logs:');
      console.error(previewLogs.join(''));
    }
    process.exit(1);
  }

  process.exit(0);
}

main().catch((err) => {
  console.error(err?.stack || err?.message || String(err));
  process.exit(1);
});
