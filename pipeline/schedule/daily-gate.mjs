import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const WEEKDAY_MAP = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const FEEDBACK_PLACEHOLDERS = new Set([
  '',
  '（未記入）',
  '(未記入)',
  '（適切 / 足りない / 過剰 ＋ 一言）',
  '(適切 / 足りない / 過剰 ＋ 一言)',
  '—',
  '-',
]);

export function sha256(text) {
  return crypto.createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex');
}

export function extractPendingInboxContent(markdown) {
  if (!markdown) return '';
  const startMatch = /^##\s+未処理メモ\s*$/m.exec(markdown);
  if (!startMatch) return '';
  const afterStart = markdown.slice(startMatch.index + startMatch[0].length);
  const endMatch = /^(?:---+\s*|##\s+.*)$/m.exec(afterStart);
  const section = endMatch ? afterStart.slice(0, endMatch.index) : afterStart;
  const withoutComments = section.replace(/<!--[\s\S]*?-->/g, '');
  return withoutComments
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

export function extractLatestReportFeedback(markdown) {
  if (!markdown) return '';
  const startMatch = /^##\s+7\.\s*ユーザー反応記入欄\s*$/m.exec(markdown);
  if (!startMatch) return '';
  const afterStart = markdown.slice(startMatch.index + startMatch[0].length);
  const endMatch = /^##\s+8\./m.exec(afterStart);
  const section = endMatch ? afterStart.slice(0, endMatch.index) : afterStart;
  const withoutComments = section.replace(/<!--[\s\S]*?-->/g, '');
  const meaningfulLines = [];
  for (const rawLine of withoutComments.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^---+$/.test(line)) continue;
    const bulletMatch = /^[-*]\s+\*\*[^*]+\*\*\s*[:：]\s*(.*)$/.exec(line);
    if (bulletMatch) {
      const value = bulletMatch[1].trim();
      if (FEEDBACK_PLACEHOLDERS.has(value)) continue;
    }
    meaningfulLines.push(line);
  }
  return meaningfulLines.join('\n');
}

export function getLocalWeekday(date, timezone = 'Asia/Tokyo') {
  const d = date instanceof Date ? date : new Date(date);
  const short = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
  }).format(d);
  if (!(short in WEEKDAY_MAP)) {
    throw new Error(`Unexpected weekday format: ${short}`);
  }
  return WEEKDAY_MAP[short];
}

export function evaluateGateDecision({
  now,
  config,
  state = {},
  inboxChanged = false,
  reportChanged = false,
}) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const timezone = config.timezone || 'Asia/Tokyo';
  const weekday = getLocalWeekday(nowDate, timezone);
  const fallbackWeekday = config.fallbackImplementWeekday ?? 6;
  const minIntervalDays = config.minAutoImplementIntervalDays ?? 6;

  if (weekday === fallbackWeekday) {
    const lastAt = state?.lastAutoImplementAt ? new Date(state.lastAutoImplementAt) : null;
    const hasValidLast = Boolean(lastAt && !Number.isNaN(lastAt.getTime()));
    const elapsedDays = hasValidLast
      ? (nowDate.getTime() - lastAt.getTime()) / (1000 * 60 * 60 * 24)
      : Infinity;

    if (!hasValidLast || elapsedDays >= minIntervalDays) {
      return {
        action: 'IMPLEMENT_CHECK',
        reason: hasValidLast
          ? `Fallback weekday (${weekday}) and ${elapsedDays.toFixed(2)} days elapsed (>= ${minIntervalDays})`
          : `Fallback weekday (${weekday}) and no previous auto-implement record`,
      };
    }
  }

  if (inboxChanged || reportChanged) {
    const sources = [];
    if (inboxChanged) sources.push('inbox');
    if (reportChanged) sources.push('report');
    return {
      action: 'COLLECT',
      reason: `Detected new feedback in: ${sources.join(', ')}`,
    };
  }

  return {
    action: 'SKIP',
    reason: 'No new inbox/report changes and not eligible for weekly implement check',
  };
}

export function buildCommandArgs({ action, config, repoDir, obsidianProjectDir }) {
  const threshold = config.quotaThresholdPercent ?? 30;
  if (action === 'IMPLEMENT_CHECK') {
    const model = config.implementModel || 'pro';
    const prompt = [
      `あなたは taste-game-factory の自律実行オーケストレーターです。対象リポジトリは ${repoDir}、Obsidian プロジェクト領域は ${obsidianProjectDir} です。`,
      '以下の手順を厳守して実行してください：',
      '1. 最初に `swarm(action:"models")` で `gemini-4-neon-high` / `gemini-4-hydrogen-medium` の `quota_remaining` と `quota_resets` を実測確認すること。',
      `2. \`quota_remaining >= ${threshold}%\` かつ（\`quota_resets\` が週次日時なら24時間以内、短期リセット時刻なら土曜フォールバック判定として）条件成立なら **Phase 2（フル自動実装）** を完走すること（未処理メモ/感想取り込み → 新世代 \`games/gen-XXX-<slug>/\` ADR → 別モデル Verifier Bias Audit → 事前予測封印 → 実装 → Gate A/B/C → \`npm run build:pages\` → \`git commit & push\` → Obsidian レポート・\`score-log.md\` 更新 → \`pipeline/schedule/state.json\` の \`lastAutoImplementAt\` を現在 ISO 時刻に更新）。`,
      `3. \`quota_remaining < ${threshold}%\` ならコード実装を一切行わず、\`pipeline/schedule/gate.log\` に実測残量%とスキップ理由を1行追記し、\`pipeline/schedule/state.json\` の \`lastQuotaSkipAt\` を更新して即終了すること。`,
      '4. `01_data/private/` への閲覧・検索・参照は絶対禁止。',
    ].join('\n');
    return [
      'new-conversation',
      `--model=${model}`,
      '--title=taste-game-factory: Phase 2 実装判定・実行',
      '--',
      prompt,
    ];
  }

  if (action === 'COLLECT') {
    const model = config.collectModel || 'flash';
    const prompt = [
      `あなたは taste-game-factory の Phase 1 情報収集担当です。対象リポジトリは ${repoDir}、Obsidian プロジェクト領域は ${obsidianProjectDir} です。`,
      '以下の制約を厳守して実行してください：',
      '1. `taste-inbox.md` の未処理メモと `reports/cycle-*.md` 最新ファイルのユーザー反応記入欄のみを取り込み、`taste-profile.md` の更新・解釈差分・予測誤差記録のみを実行すること。',
      '2. **コード実装（`games/` 配下の作成・編集等）は絶対禁止。**',
      '3. 普段の他ノートや `01_data/private/` は一切参照禁止。',
    ].join('\n');
    return [
      'new-conversation',
      `--model=${model}`,
      '--title=taste-game-factory: Phase 1 情報収集',
      '--',
      prompt,
    ];
  }

  return [];
}

function parseCliArgs(argv) {
  const result = {
    configPath: process.env.TGF_SCHEDULE_CONFIG || '',
    dryRun: false,
    now: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      result.dryRun = true;
    } else if (arg === '--config' && argv[i + 1]) {
      result.configPath = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--config=')) {
      result.configPath = arg.slice('--config='.length);
    } else if (arg === '--now' && argv[i + 1]) {
      result.now = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--now=')) {
      result.now = arg.slice('--now='.length);
    }
  }
  return result;
}

function readOptionalFile(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return '';
    throw err;
  }
}

function readLatestReportMarkdown(obsidianProjectDir) {
  const reportsDir = path.join(obsidianProjectDir, 'reports');
  let entries = [];
  try {
    entries = fs.readdirSync(reportsDir);
  } catch (err) {
    if (err && err.code === 'ENOENT') return '';
    throw err;
  }
  const cycleFiles = entries
    .filter((name) => /^cycle-.*\.md$/.test(name))
    .sort((a, b) => b.localeCompare(a));
  if (cycleFiles.length === 0) return '';
  return readOptionalFile(path.join(reportsDir, cycleFiles[0]));
}

function readState(statePath) {
  const raw = readOptionalFile(statePath);
  if (!raw) return {};
  return JSON.parse(raw);
}

function writeState(statePath, state) {
  fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

function appendGateLog(logPath, timestampIso, action, reason) {
  const line = `${timestampIso} [${action}] ${reason}\n`;
  fs.appendFileSync(logPath, line, 'utf8');
}

function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const configPath = path.resolve(
    cli.configPath || path.join(scriptDir, 'local.config.json')
  );
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const now = cli.now ? new Date(cli.now) : new Date();
  if (Number.isNaN(now.getTime())) {
    throw new Error(`Invalid --now timestamp: ${cli.now}`);
  }

  const scheduleDir = path.dirname(configPath);
  const statePath = path.join(scheduleDir, 'state.json');
  const logPath = path.join(scheduleDir, 'gate.log');

  const inboxMarkdown = readOptionalFile(
    path.join(config.obsidianProjectDir, 'taste-inbox.md')
  );
  const latestReportMarkdown = readLatestReportMarkdown(config.obsidianProjectDir);
  const state = readState(statePath);

  const pendingInbox = extractPendingInboxContent(inboxMarkdown);
  const latestFeedback = extractLatestReportFeedback(latestReportMarkdown);
  const inboxHash = sha256(pendingInbox);
  const reportHash = sha256(latestFeedback);

  const inboxChanged = pendingInbox.length > 0 && inboxHash !== state.lastInboxHash;
  const reportChanged = latestFeedback.length > 0 && reportHash !== state.lastReportHash;

  const decision = evaluateGateDecision({
    now,
    config,
    state,
    inboxChanged,
    reportChanged,
  });

  const timezone = config.timezone || 'Asia/Tokyo';
  const weekday = getLocalWeekday(now, timezone);
  const args = buildCommandArgs({
    action: decision.action,
    config,
    repoDir: config.repoDir,
    obsidianProjectDir: config.obsidianProjectDir,
  });
  const agentapiExe = process.env.ANTIGRAVITY_AGENTAPI_EXE || 'agentapi';

  if (cli.dryRun) {
    const output = {
      action: decision.action,
      reason: decision.reason,
      weekday,
      inboxChanged,
      reportChanged,
      command: args.length > 0 ? [agentapiExe, ...args] : null,
    };
    process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
    return;
  }

  const nowIso = now.toISOString();
  if (decision.action === 'SKIP') {
    appendGateLog(logPath, nowIso, decision.action, decision.reason);
    return;
  }

  const child = spawnSync(agentapiExe, args, {
    cwd: config.repoDir,
    stdio: 'inherit',
  });
  if (child.error || child.status !== 0) {
    const errMsg = child.error ? child.error.message : `exit status ${child.status}`;
    appendGateLog(logPath, nowIso, `${decision.action}_ERROR`, errMsg);
    process.exitCode = child.status || 1;
    return;
  }

  if (decision.action === 'COLLECT') {
    writeState(statePath, {
      ...state,
      lastInboxHash: inboxHash,
      lastReportHash: reportHash,
      lastCollectTriggeredAt: nowIso,
    });
  }

  appendGateLog(logPath, nowIso, decision.action, decision.reason);
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main();
}
