import type { Judgment } from '../core/engine';
import type { Cue, SceneNumber } from '../core/rhythm';

export class ShadowAudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.8;

  private lastSixteenthStep = -1;
  private triggeredPrecursors = new Set<number>();
  private lastRiserStep = -1;

  private ensureContext(): AudioContext | null {
    try {
      if (typeof window === 'undefined') return null;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume;
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    try {
      const length = Math.floor(ctx.sampleRate * 0.4);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    } catch {
      return null;
    }
  }

  public unlock(): void {
    this.ensureContext();
  }

  public reset(): void {
    this.lastSixteenthStep = -1;
    this.lastRiserStep = -1;
    this.triggeredPrecursors.clear();
  }

  public setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    this.syncMasterGain();
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.syncMasterGain();
  }

  private syncMasterGain(): void {
    try {
      if (!this.ctx || !this.masterGain) return;
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.015,
      );
    } catch {
      // Ignore audio errors
    }
  }

  public updateGroove(params: {
    elapsedMs: number;
    bpm: number;
    scene: SceneNumber;
    inSilence: boolean;
    isHolding: boolean;
    holdProgress: number;
    cues: readonly Cue[];
  }): void {
    if (this.muted || this.volume <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;

    try {
      // Precursor cue ticks (1 beat before cue target)
      for (const cue of params.cues) {
        if (
          !this.triggeredPrecursors.has(cue.id) &&
          params.elapsedMs >= cue.precursorMs &&
          params.elapsedMs < cue.targetMs
        ) {
          this.triggeredPrecursors.add(cue.id);
          this.playPrecursorTick(ctx, cue.type === 'HOLD');
        }
      }

      // Hold rising riser
      if (params.isHolding) {
        const riserStep = Math.floor(params.holdProgress * 12);
        if (riserStep !== this.lastRiserStep) {
          this.lastRiserStep = riserStep;
          this.playRiserStep(ctx, params.holdProgress);
        }
      } else {
        this.lastRiserStep = -1;
      }

      // Silence break: drop groove completely for maximum contrast
      if (params.inSilence) return;

      const sixteenthMs = 60000 / params.bpm / 4;
      const step = Math.floor(params.elapsedMs / sixteenthMs);
      if (step <= this.lastSixteenthStep) return;
      this.lastSixteenthStep = step;

      const stepInBar = step % 16;

      // Kick on 0, 6, 8, 10 (16-beat groove)
      if (stepInBar === 0 || stepInBar === 8 || (params.scene >= 2 && stepInBar === 6)) {
        this.playKick(ctx);
      }

      // Tight snare on 4 & 12
      if (stepInBar === 4 || stepInBar === 12) {
        this.playSnare(ctx);
      }

      // Crisp 16th hi-hat
      const hatGain = stepInBar % 2 === 0 ? 0.08 : 0.04;
      this.playHiHat(ctx, hatGain);

      // Sharp percussive short stab (AUD-01)
      if (stepInBar === 2 || stepInBar === 10 || (params.scene === 3 && stepInBar === 14)) {
        this.playPercStab(ctx, params.scene, stepInBar);
      }
    } catch {
      // Never throw from audio path
    }
  }

  private playKick(ctx: AudioContext): void {
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.09);

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private playSnare(ctx: AudioContext): void {
    if (!this.masterGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1850, now);
    filter.Q.setValueAtTime(1.4, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.1);
  }

  private playHiHat(ctx: AudioContext, level: number): void {
    if (!this.masterGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6800, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.04);
  }

  private playPercStab(ctx: AudioContext, scene: SceneNumber, stepInBar: number): void {
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const freqs = scene === 3 ? [330, 440, 523.25] : [220, 293.66, 329.63];
    const freq = freqs[stepInBar % freqs.length];

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + 0.055);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  private playPrecursorTick(ctx: AudioContext, isHold: boolean): void {
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isHold ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(isHold ? 660 : 1180, now);
    osc.frequency.exponentialRampToValueAtTime(isHold ? 880 : 1480, now + 0.045);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  private playRiserStep(ctx: AudioContext, progress: number): void {
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const freq = 260 + Math.min(1.2, progress) * 620;
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playSnapCut(judgment: Judgment, afterSilence: boolean): void {
    if (this.muted || this.volume <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;

    try {
      const now = ctx.currentTime;

      // Crisp shutter slash
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(judgment === 'CUT!' ? 3600 : 2400, now);
        filter.Q.setValueAtTime(2.5, now);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(afterSilence ? 0.34 : 0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        src.start(now);
        src.stop(now + 0.12);
      }

      // Metallic blade ping
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(judgment === 'CUT!' ? 1560 : 1040, now);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.09);

      oscGain.gain.setValueAtTime(0.16, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(oscGain);
      oscGain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.11);

      if (afterSilence) {
        this.playKick(ctx);
      }
    } catch {
      // Ignore audio errors
    }
  }

  public playHoldRelease(judgment: Judgment): void {
    if (this.muted || this.volume <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;

    try {
      this.playSnapCut(judgment, true);
      const now = ctx.currentTime;
      const sub = ctx.createOscillator();
      const gain = ctx.createGain();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(160, now);
      sub.frequency.exponentialRampToValueAtTime(38, now + 0.22);

      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      sub.connect(gain);
      gain.connect(this.masterGain);
      sub.start(now);
      sub.stop(now + 0.25);
    } catch {
      // Ignore audio errors
    }
  }

  public playNgJam(): void {
    if (this.muted || this.volume <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.24);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.26);
    } catch {
      // Ignore audio errors
    }
  }
}
