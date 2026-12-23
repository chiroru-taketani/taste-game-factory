import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const GAMES_DIR = path.join(ROOT_DIR, 'games');
const DIST_PAGES_DIR = path.join(ROOT_DIR, 'dist-pages');
const VITE_BIN = path.join(ROOT_DIR, 'node_modules', '.bin', 'vite');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function discoverGenerations() {
  if (!fs.existsSync(GAMES_DIR)) {
    throw new Error(`games directory not found: ${GAMES_DIR}`);
  }

  const entries = fs.readdirSync(GAMES_DIR, { withFileTypes: true });
  const generations = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name === '_template' || !entry.name.startsWith('gen-')) continue;

    const gameDir = path.join(GAMES_DIR, entry.name);
    const metaPath = path.join(gameDir, 'tgf.meta.json');
    if (!fs.existsSync(metaPath)) {
      throw new Error(`Missing tgf.meta.json in ${gameDir}`);
    }

    const rawMeta = fs.readFileSync(metaPath, 'utf8');
    const meta = JSON.parse(rawMeta);
    generations.push({
      dirName: entry.name,
      gameDir,
      meta,
    });
  }

  generations.sort((a, b) => (b.meta.cycle ?? 0) - (a.meta.cycle ?? 0));
  return generations;
}

function buildGeneration(gen) {
  const { dirName, gameDir } = gen;
  console.log(`[build-pages] Building ${dirName}...`);

  execFileSync(VITE_BIN, ['build', '--base=./'], {
    cwd: gameDir,
    stdio: 'inherit',
  });

  const gameDistDir = path.join(gameDir, 'dist');
  if (!fs.existsSync(gameDistDir)) {
    throw new Error(`Build output not found: ${gameDistDir}`);
  }

  const targetDir = path.join(DIST_PAGES_DIR, 'games', dirName);
  fs.mkdirSync(targetDir, { recursive: true });
  fs.cpSync(gameDistDir, targetDir, { recursive: true });

  const builtIndexPath = path.join(targetDir, 'index.html');
  if (!fs.existsSync(builtIndexPath)) {
    throw new Error(`Built index.html not found: ${builtIndexPath}`);
  }

  const builtHtml = fs.readFileSync(builtIndexPath, 'utf8');
  if (/(?:src|href)=["']\/assets\//.test(builtHtml)) {
    throw new Error(
      `Root-absolute /assets/ path detected in ${builtIndexPath}. Ensure base: './' is applied.`,
    );
  }
}

function renderStyles() {
  return `:root {
  --bg: #0a0c10;
  --surface: #12161f;
  --surface-elevated: #181e2a;
  --border: #f0f4ff;
  --border-muted: #343d52;
  --text: #f5f7ff;
  --text-muted: #a6b0c3;
  --accent: #ffe600;
  --accent-ink: #0a0c10;
  --cyan: #38e8ff;
  --ok: #4ade80;
  --warn: #fbbf24;
  --shadow: 6px 6px 0 #000000;
}

* {
  box-sizing: border-box;
}

html,
body {
  margin: 0;
  padding: 0;
  background: var(--bg);
  color: var(--text);
  font-family: "Inter", "Hiragino Kaku Gothic ProN", "Noto Sans JP", system-ui, sans-serif;
  line-height: 1.6;
}

a {
  color: inherit;
}

.container {
  max-width: 1120px;
  margin: 0 auto;
  padding: 32px 20px 64px;
}

.hero {
  border: 3px solid var(--border);
  background: var(--surface);
  box-shadow: var(--shadow);
  padding: 28px 28px 24px;
  margin-bottom: 32px;
}

.eyebrow {
  display: inline-block;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--accent);
  margin-bottom: 8px;
}

.hero h1 {
  margin: 0 0 10px;
  font-size: clamp(1.7rem, 3.6vw, 2.5rem);
  line-height: 1.15;
  letter-spacing: -0.02em;
}

.hero-desc {
  margin: 0 0 20px;
  color: var(--text-muted);
  max-width: 78ch;
  font-size: 0.96rem;
}

.pipeline-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.pipeline-step {
  border: 2px solid var(--border-muted);
  background: var(--surface-elevated);
  padding: 10px 12px;
}

.pipeline-step-num {
  display: block;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--cyan);
  margin-bottom: 2px;
}

.pipeline-step-label {
  font-size: 0.86rem;
  font-weight: 700;
}

.section-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 18px;
  border-bottom: 2px solid var(--border-muted);
  padding-bottom: 10px;
}

.section-header h2 {
  margin: 0;
  font-size: 1.25rem;
  letter-spacing: 0.02em;
}

.build-meta {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.8rem;
  color: var(--text-muted);
}

.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 22px;
}

.card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  border: 3px solid var(--border);
  background: var(--surface);
  box-shadow: var(--shadow);
  padding: 20px;
}

.card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.cycle-tag {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.82rem;
  font-weight: 800;
  background: var(--border);
  color: var(--accent-ink);
  padding: 3px 9px;
}

.card-date {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.8rem;
  color: var(--text-muted);
}

.decision-badge {
  font-size: 0.76rem;
  font-weight: 700;
  border: 2px solid var(--cyan);
  color: var(--cyan);
  padding: 2px 8px;
}

.card-title {
  margin: 0 0 4px;
  font-size: 1.32rem;
  line-height: 1.25;
}

.card-subtitle {
  margin: 0 0 12px;
  font-size: 0.88rem;
  color: var(--cyan);
  font-weight: 600;
}

.card-summary {
  margin: 0 0 16px;
  font-size: 0.92rem;
  color: var(--text-muted);
}

.probes-box {
  border: 2px solid var(--border-muted);
  background: var(--surface-elevated);
  padding: 10px 12px;
  margin-bottom: 16px;
}

.probes-title {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--accent);
  text-transform: uppercase;
  margin: 0 0 6px;
}

.probes-list {
  margin: 0;
  padding-left: 18px;
  font-size: 0.83rem;
  color: var(--text);
}

.probes-list li + li {
  margin-top: 4px;
}

.metrics-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 18px;
}

.metric {
  border: 2px solid var(--border-muted);
  padding: 8px 10px;
  background: var(--bg);
}

.metric-label {
  display: block;
  font-size: 0.7rem;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.metric-value {
  display: block;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.95rem;
  font-weight: 700;
  margin-top: 2px;
}

.metric-sub {
  display: block;
  font-size: 0.72rem;
  color: var(--text-muted);
}

.card-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 4px;
}

.play-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: 11px 16px;
  border: 3px solid var(--border);
  background: var(--accent);
  color: var(--accent-ink);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.95rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-decoration: none;
  transition: transform 0.1s ease, background-color 0.1s ease;
}

.play-btn:hover {
  background: var(--cyan);
  transform: translate(-2px, -2px);
}

.gen-id {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.75rem;
  color: var(--text-muted);
}

@media (max-width: 760px) {
  .container {
    padding: 18px 14px 48px;
  }

  .hero {
    padding: 20px 16px;
  }

  .pipeline-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .metrics-grid {
    grid-template-columns: 1fr;
  }
}
`;
}

function renderCard(gen) {
  const { dirName, meta } = gen;
  const probesHtml = (meta.probes ?? [])
    .map((probe) => `<li>${escapeHtml(probe)}</li>`)
    .join('');

  const predScore =
    meta.prediction?.score !== null && meta.prediction?.score !== undefined
      ? String(meta.prediction.score)
      : '—';
  const predRange = meta.prediction?.range ? `(${meta.prediction.range})` : '';

  const actualScore =
    meta.actual?.score !== null && meta.actual?.score !== undefined
      ? String(meta.actual.score)
      : meta.actual?.note ?? '未計測';

  const gateCScore =
    meta.gateC?.score !== undefined
      ? `${meta.gateC.score}/${meta.gateC.max ?? 100}`
      : '—';
  const ngCount = meta.gateC?.ngViolations ?? 0;

  return `<article class="card">
  <div>
    <div class="card-top">
      <div>
        <span class="cycle-tag">CYCLE #${escapeHtml(meta.cycle)}</span>
        <span class="card-date">${escapeHtml(meta.date)}</span>
      </div>
      <span class="decision-badge">${escapeHtml(meta.decisionType)}</span>
    </div>
    <h3 class="card-title">${escapeHtml(meta.title)}</h3>
    <p class="card-subtitle">${escapeHtml(meta.subtitle)}</p>
    <p class="card-summary">${escapeHtml(meta.summary)}</p>
    <div class="probes-box">
      <p class="probes-title">Explore Probes</p>
      <ul class="probes-list">${probesHtml}</ul>
    </div>
  </div>
  <div>
    <div class="metrics-grid">
      <div class="metric">
        <span class="metric-label">AI Prediction</span>
        <span class="metric-value">${escapeHtml(predScore)}</span>
        <span class="metric-sub">${escapeHtml(predRange)}</span>
      </div>
      <div class="metric">
        <span class="metric-label">Actual Score</span>
        <span class="metric-value">${escapeHtml(actualScore)}</span>
        <span class="metric-sub">Human Play</span>
      </div>
      <div class="metric">
        <span class="metric-label">Gate C</span>
        <span class="metric-value">${escapeHtml(gateCScore)}</span>
        <span class="metric-sub">NG: ${escapeHtml(ngCount)}</span>
      </div>
    </div>
    <div class="card-actions">
      <a class="play-btn" href="./games/${escapeHtml(dirName)}/">PLAY</a>
      <span class="gen-id">${escapeHtml(dirName)}</span>
    </div>
  </div>
</article>`;
}

function renderIndexHtml(generations, builtAt) {
  const cardsHtml = generations.map(renderCard).join('\n');

  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Taste Game Factory // Evolution Archive</title>
  <link rel="stylesheet" href="./style.css" />
</head>
<body>
  <main class="container">
    <header class="hero">
      <span class="eyebrow">TASTE GAME FACTORY // EVOLUTION ARCHIVE</span>
      <h1>ガラス張り認知パイプラインによる自律ゲーム進化アーカイブ</h1>
      <p class="hero-desc">
        個人の趣味嗜好を解釈し、プレイ前の事前予測を封印した上で最小ゲームを自律生成・自動検証（Gate A/B/C）し、実測フィードバックとの予測誤差から次サイクルへ進化させる実験ショールームです。
      </p>
      <div class="pipeline-strip">
        <div class="pipeline-step">
          <span class="pipeline-step-num">01 / INTERPRET</span>
          <span class="pipeline-step-label">嗜好解釈</span>
        </div>
        <div class="pipeline-step">
          <span class="pipeline-step-num">02 / SEAL</span>
          <span class="pipeline-step-label">事前予測封印</span>
        </div>
        <div class="pipeline-step">
          <span class="pipeline-step-num">03 / SYNTHESIZE</span>
          <span class="pipeline-step-label">自律生成・検証</span>
        </div>
        <div class="pipeline-step">
          <span class="pipeline-step-num">04 / ANALYZE</span>
          <span class="pipeline-step-label">予測誤差分析</span>
        </div>
      </div>
    </header>

    <section aria-label="Generations Archive">
      <div class="section-header">
        <h2>Generations (${generations.length})</h2>
        <span class="build-meta">Built: ${escapeHtml(builtAt)}</span>
      </div>
      <div class="cards">
        ${cardsHtml}
      </div>
    </section>
  </main>
</body>
</html>
`;
}

function main() {
  const generations = discoverGenerations();
  if (generations.length === 0) {
    throw new Error('No generation directories (games/gen-*) found.');
  }

  fs.rmSync(DIST_PAGES_DIR, { recursive: true, force: true });
  fs.mkdirSync(DIST_PAGES_DIR, { recursive: true });

  for (const gen of generations) {
    buildGeneration(gen);
  }

  const builtAt = new Date().toISOString();
  const historyPayload = {
    builtAt,
    count: generations.length,
    generations: generations.map((g) => ({
      dirName: g.dirName,
      ...g.meta,
    })),
  };

  fs.writeFileSync(
    path.join(DIST_PAGES_DIR, 'history.json'),
    `${JSON.stringify(historyPayload, null, 2)}\n`,
    'utf8',
  );
  fs.writeFileSync(path.join(DIST_PAGES_DIR, 'style.css'), renderStyles(), 'utf8');
  fs.writeFileSync(
    path.join(DIST_PAGES_DIR, 'index.html'),
    renderIndexHtml(generations, builtAt),
    'utf8',
  );
  fs.writeFileSync(path.join(DIST_PAGES_DIR, '.nojekyll'), '', 'utf8');

  console.log(
    `[build-pages] Done. Generated showroom for ${generations.length} generation(s) in ${DIST_PAGES_DIR}`,
  );
}

main();
