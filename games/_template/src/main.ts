import './style.css';
import type {} from '../../../pipeline/contract/tgf-contract';
import { PulseEngine } from './core/engine';
import { SoundSynth } from './audio/sound';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

const scoreEl = document.getElementById('hud-score')!;
const comboEl = document.getElementById('hud-combo')!;
const timeEl = document.getElementById('hud-time')!;
const muteBtn = document.querySelector('[data-tgf-mute]') as HTMLButtonElement;
const startBtn = document.querySelector('[data-tgf-start]') as HTMLButtonElement;
const restartBtn = document.querySelector('[data-tgf-restart]') as HTMLButtonElement;
const titleOverlay = document.getElementById('title-overlay')!;
const gameoverOverlay = document.getElementById('gameover-overlay')!;
const finalScoreEl = document.getElementById('final-score')!;
const finalComboEl = document.getElementById('final-combo')!;

const engine = new PulseEngine(12345);
const sound = new SoundSynth();

function syncUI(): void {
  const s = engine.getState();
  scoreEl.textContent = String(s.score);
  comboEl.textContent = String(s.combo);
  const remainSec = Math.max(0, (s.durationMs - s.elapsedMs) / 1000);
  timeEl.textContent = `${remainSec.toFixed(1)}s`;

  muteBtn.setAttribute('aria-pressed', String(s.muted));
  muteBtn.textContent = s.muted ? '音声: OFF (ミュート)' : '音声: ON';

  titleOverlay.classList.toggle('hidden', s.phase !== 'title');
  gameoverOverlay.classList.toggle('hidden', s.phase !== 'gameover');

  if (s.phase === 'gameover') {
    finalScoreEl.textContent = String(s.score);
    finalComboEl.textContent = String(s.bestCombo);
  }
}

function handleAction(): void {
  const { judgment } = engine.triggerPulse();
  if (judgment) {
    sound.playJudgment(judgment);
    syncUI();
  }
}

muteBtn.addEventListener('click', () => {
  const nextMuted = !engine.getState().muted;
  engine.setMuted(nextMuted);
  sound.setMuted(nextMuted);
  syncUI();
});

startBtn.addEventListener('click', () => {
  engine.start();
  sound.playTone(523.25, 0.08, 'triangle', 0.12);
  syncUI();
});

restartBtn.addEventListener('click', () => {
  engine.restart();
  sound.playTone(523.25, 0.08, 'triangle', 0.12);
  syncUI();
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
    if (engine.getState().phase === 'playing') {
      e.preventDefault();
      handleAction();
    }
  }
});

canvas.addEventListener('pointerdown', () => {
  if (engine.getState().phase === 'playing') {
    handleAction();
  }
});

function resizeCanvas(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.floor(window.innerWidth * dpr));
  const h = Math.max(1, Math.floor(window.innerHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

function render(): void {
  resizeCanvas();
  const s = engine.getState();
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;

  const shakeAmp = s.shakeMs > 0 ? (s.shakeMs / 130) * 10 : 0;
  const ox = shakeAmp > 0 ? (Math.sin(s.elapsedMs * 0.15) * shakeAmp) : 0;
  const oy = shakeAmp > 0 ? (Math.cos(s.elapsedMs * 0.21) * shakeAmp) : 0;

  ctx.save();
  ctx.fillStyle = '#0d0f17';
  ctx.fillRect(0, 0, w, h);

  ctx.translate(ox, oy);

  const baseRadius = Math.min(w, h) * 0.22;
  const shrink = 1 - s.beatProgress * 0.55;
  const ringRadius = Math.max(24, baseRadius * (1 + shrink * 0.7));

  // Background grid accents
  ctx.strokeStyle = '#1f263b';
  ctx.lineWidth = 2;
  const grid = 80;
  for (let x = 0; x < w; x += grid) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += grid) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Target core circle with thick cartoon outline (VIS-01)
  ctx.fillStyle = `hsl(${s.accentHue}, 82%, 58%)`;
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, baseRadius * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Target ring
  ctx.strokeStyle = '#06d6a0';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, baseRadius, 0, Math.PI * 2);
  ctx.stroke();

  // Closing beat ring
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
  ctx.stroke();

  // Judgment label
  if (s.lastJudgment && s.phase === 'playing') {
    ctx.font = `900 ${Math.round(Math.min(w, h) * 0.055)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#0d0f17';
    ctx.fillStyle =
      s.lastJudgment === 'PERFECT'
        ? '#06d6a0'
        : s.lastJudgment === 'GOOD'
          ? '#ffd166'
          : '#ef476f';
    ctx.strokeText(s.lastJudgment, cx, cy - baseRadius * 1.25);
    ctx.fillText(s.lastJudgment, cx, cy - baseRadius * 1.25);
  }

  ctx.restore();
}

let lastTime = performance.now();
function loop(now: number): void {
  const dt = Math.min(100, now - lastTime);
  lastTime = now;
  engine.step(dt);
  syncUI();
  render();
  requestAnimationFrame(loop);
}

window.__TGF__ = {
  getState: () => engine.getSnapshot(),
  start: () => {
    engine.start();
    syncUI();
  },
  restart: () => {
    engine.restart();
    syncUI();
  },
  setMuted: (muted: boolean) => {
    engine.setMuted(muted);
    sound.setMuted(muted);
    syncUI();
  },
  setSeed: (seed: number) => {
    engine.setSeed(seed);
    syncUI();
  },
  getRecommendedActions: () => [
    { type: 'wait', durationMs: 250 },
    { type: 'key', code: 'Space' },
    { type: 'wait', durationMs: 250 },
    { type: 'key', code: 'Space' },
    { type: 'wait', durationMs: 200 },
  ],
};

syncUI();
render();
requestAnimationFrame(loop);
