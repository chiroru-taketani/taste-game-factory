import './style.css';
import type {} from '../../../pipeline/contract/tgf-contract';
import { ShadowAudioSynth } from './audio/synth';
import { ShadowCutEngine, TOTAL_DIRECTOR_COMMENTS } from './core/engine';
import { renderShadowCut } from './render/canvas';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

const scoreEl = document.getElementById('hud-score')!;
const comboEl = document.getElementById('hud-combo')!;
const sceneEl = document.getElementById('hud-scene')!;
const timeEl = document.getElementById('hud-time')!;

const muteBtn = document.querySelector('[data-tgf-mute]') as HTMLButtonElement;
const volumeSlider = document.querySelector('[data-tgf-volume]') as HTMLInputElement;
const startBtn = document.querySelector('[data-tgf-start]') as HTMLButtonElement;
const restartBtn = document.querySelector('[data-tgf-restart]') as HTMLButtonElement;

const titleOverlay = document.getElementById('title-overlay')!;
const titleArchiveEl = document.getElementById('title-archive')!;
const resultOverlay = document.getElementById('result-overlay')!;
const resultEyebrowEl = document.getElementById('result-eyebrow')!;
const resultRankEl = document.getElementById('result-rank')!;
const finalScoreEl = document.getElementById('final-score')!;
const finalComboEl = document.getElementById('final-combo')!;
const archiveCountEl = document.getElementById('archive-count')!;
const directorCommentEl = document.getElementById('director-comment')!;

const engine = new ShadowCutEngine(16001);
const synth = new ShadowAudioSynth();

function syncUI(): void {
  const s = engine.getSnapshot();
  scoreEl.textContent = String(s.score);
  comboEl.textContent = String(s.combo);
  sceneEl.textContent = `${s.scene}/3`;
  const remainSec = Math.max(0, (s.durationMs - s.elapsedMs) / 1000);
  timeEl.textContent = `${remainSec.toFixed(1)}s`;

  muteBtn.setAttribute('aria-pressed', String(s.muted));
  muteBtn.textContent = s.muted ? '音声: OFF' : '音声: ON';
  volumeSlider.value = String(Math.round(s.volume * 100));

  titleOverlay.classList.toggle('hidden', s.phase !== 'title');
  const isFinished = s.phase === 'clear' || s.phase === 'gameover';
  resultOverlay.classList.toggle('hidden', !isFinished);

  if (s.phase === 'title') {
    if (s.archive.bestRank || s.archive.highScore > 0) {
      titleArchiveEl.classList.remove('hidden');
      titleArchiveEl.textContent = `BEST: ${s.archive.highScore} (${s.archive.bestRank ?? '-'}) // 監督評 ${s.archive.unlockedComments.length}/${TOTAL_DIRECTOR_COMMENTS}`;
    } else {
      titleArchiveEl.classList.add('hidden');
    }
  }

  if (isFinished) {
    resultEyebrowEl.textContent =
      s.phase === 'clear' ? 'WRAP // FILM COMPLETE' : 'NG TAKE // FILM JAM';
    resultRankEl.textContent = s.rank;
    finalScoreEl.textContent = String(s.score);
    finalComboEl.textContent = String(s.bestCombo);
    archiveCountEl.textContent = `${s.archive.unlockedComments.length} / ${TOTAL_DIRECTOR_COMMENTS}`;
    directorCommentEl.textContent = s.directorComment;
  }
}

function handlePressDown(): void {
  if (engine.getSnapshot().phase !== 'playing') return;
  synth.unlock();
  const res = engine.pressDown();
  if (res.judgment) {
    synth.playSnapCut(res.judgment, res.afterSilence);
    syncUI();
  }
}

function handleReleaseUp(): void {
  if (engine.getSnapshot().phase !== 'playing') return;
  const res = engine.releaseUp();
  if (res.judgment) {
    if (res.judgment === 'FAILSOFT') {
      synth.playSnapCut('GOOD', false);
    } else {
      synth.playHoldRelease(res.judgment);
    }
    syncUI();
  }
}

muteBtn.addEventListener('click', () => {
  const nextMuted = !engine.getSnapshot().muted;
  engine.setMuted(nextMuted);
  synth.setMuted(nextMuted);
  syncUI();
});

volumeSlider.addEventListener('input', () => {
  const val = Number(volumeSlider.value) / 100;
  engine.setVolume(val);
  synth.setVolume(val);
  if (val > 0 && engine.getSnapshot().muted) {
    engine.setMuted(false);
    synth.setMuted(false);
  }
  syncUI();
});

startBtn.addEventListener('click', () => {
  synth.unlock();
  synth.reset();
  engine.start();
  syncUI();
});

restartBtn.addEventListener('click', () => {
  synth.unlock();
  synth.reset();
  engine.restart();
  syncUI();
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    if (engine.getSnapshot().phase === 'playing') {
      e.preventDefault();
      if (!e.repeat) {
        handlePressDown();
      }
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    if (engine.getSnapshot().phase === 'playing') {
      e.preventDefault();
      handleReleaseUp();
    }
  }
});

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (engine.getSnapshot().phase === 'playing') {
    handlePressDown();
  }
});

window.addEventListener('pointerup', () => {
  if (engine.getSnapshot().phase === 'playing') {
    handleReleaseUp();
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

let lastTime = performance.now();
function loop(now: number): void {
  const dt = Math.min(100, Math.max(0, now - lastTime));
  lastTime = now;

  const { missedCues } = engine.step(dt);
  if (missedCues.length > 0) {
    synth.playNgJam();
  }

  const snap = engine.getSnapshot();
  if (snap.phase === 'playing') {
    synth.updateGroove({
      elapsedMs: snap.elapsedMs,
      bpm: snap.bpm,
      scene: snap.scene,
      inSilence: snap.inSilence,
      isHolding: snap.isHolding,
      holdProgress: snap.holdProgress,
      cues: engine.getSchedule().cues,
    });
  }

  resizeCanvas();
  renderShadowCut(ctx, canvas.width, canvas.height, snap);
  syncUI();

  requestAnimationFrame(loop);
}

window.__TGF__ = {
  getState: () => engine.getState(),
  start: () => {
    synth.reset();
    engine.start();
    syncUI();
  },
  restart: () => {
    synth.reset();
    engine.restart();
    syncUI();
  },
  setMuted: (muted: boolean) => {
    engine.setMuted(muted);
    synth.setMuted(muted);
    syncUI();
  },
  setSeed: (seed: number) => {
    engine.setSeed(seed);
    syncUI();
  },
  getRecommendedActions: () => engine.getRecommendedActions(),
};

syncUI();
requestAnimationFrame(loop);
