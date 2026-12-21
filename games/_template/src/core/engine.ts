import type { TGFPhase, TGFStateSnapshot } from '../../../../pipeline/contract/tgf-contract';

export type Judgment = 'PERFECT' | 'GOOD' | 'MISS';

export interface EngineState {
  phase: TGFPhase;
  score: number;
  combo: number;
  bestCombo: number;
  elapsedMs: number;
  durationMs: number;
  muted: boolean;
  seed: number;
  bpm: number;
  beatProgress: number;
  lastJudgment: Judgment | null;
  hitStopMs: number;
  shakeMs: number;
  accentHue: number;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class PulseEngine {
  private state: EngineState;
  private rng: () => number;

  constructor(seed = 12345, durationMs = 45000, bpm = 120) {
    this.rng = mulberry32(seed);
    this.state = {
      phase: 'title',
      score: 0,
      combo: 0,
      bestCombo: 0,
      elapsedMs: 0,
      durationMs,
      muted: false,
      seed,
      bpm,
      beatProgress: 0,
      lastJudgment: null,
      hitStopMs: 0,
      shakeMs: 0,
      accentHue: Math.floor(this.rng() * 360),
    };
  }

  getState(): Readonly<EngineState> {
    return this.state;
  }

  getSnapshot(): TGFStateSnapshot {
    return {
      phase: this.state.phase,
      score: this.state.score,
      elapsedMs: this.state.elapsedMs,
      muted: this.state.muted,
      seed: this.state.seed,
      meta: {
        combo: this.state.combo,
        bestCombo: this.state.bestCombo,
        lastJudgment: this.state.lastJudgment,
        accentHue: this.state.accentHue,
      },
    };
  }

  start(): void {
    this.state.phase = 'playing';
    this.state.score = 0;
    this.state.combo = 0;
    this.state.bestCombo = 0;
    this.state.elapsedMs = 0;
    this.state.beatProgress = 0;
    this.state.lastJudgment = null;
    this.state.hitStopMs = 0;
    this.state.shakeMs = 0;
  }

  restart(): void {
    this.setSeed(this.state.seed);
    this.start();
  }

  setMuted(muted: boolean): void {
    this.state.muted = muted;
  }

  setSeed(seed: number): void {
    this.state.seed = seed;
    this.rng = mulberry32(seed);
    this.state.accentHue = Math.floor(this.rng() * 360);
  }

  step(dtMs: number): void {
    if (this.state.phase !== 'playing' || dtMs <= 0) {
      return;
    }

    this.state.elapsedMs += dtMs;
    if (this.state.hitStopMs > 0) {
      this.state.hitStopMs = Math.max(0, this.state.hitStopMs - dtMs);
    }
    if (this.state.shakeMs > 0) {
      this.state.shakeMs = Math.max(0, this.state.shakeMs - dtMs);
    }

    const beatMs = 60000 / this.state.bpm;
    this.state.beatProgress = (this.state.elapsedMs % beatMs) / beatMs;

    if (this.state.elapsedMs >= this.state.durationMs) {
      this.state.elapsedMs = this.state.durationMs;
      this.state.phase = 'gameover';
    }
  }

  triggerPulse(): { judgment: Judgment | null; points: number } {
    if (this.state.phase !== 'playing') {
      return { judgment: null, points: 0 };
    }

    const distance = Math.min(this.state.beatProgress, 1 - this.state.beatProgress);
    let judgment: Judgment;
    let basePoints = 0;

    if (distance <= 0.22) {
      judgment = 'PERFECT';
      basePoints = 150;
      this.state.combo += 1;
      this.state.hitStopMs = 45;
      this.state.shakeMs = 130;
    } else if (distance <= 0.38) {
      judgment = 'GOOD';
      basePoints = 80;
      this.state.combo += 1;
      this.state.hitStopMs = 25;
      this.state.shakeMs = 70;
    } else {
      judgment = 'MISS';
      basePoints = 0;
      this.state.combo = 0;
      this.state.shakeMs = 90;
    }

    const multiplier = 1 + Math.min(this.state.combo, 20) * 0.1;
    const points = Math.round(basePoints * multiplier);
    this.state.score += points;
    this.state.bestCombo = Math.max(this.state.bestCombo, this.state.combo);
    this.state.lastJudgment = judgment;
    this.state.accentHue = Math.floor(this.rng() * 360);

    return { judgment, points };
  }
}
