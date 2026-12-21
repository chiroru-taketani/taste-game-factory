import { describe, expect, it } from 'vitest';
import { PulseEngine } from './engine';

describe('PulseEngine', () => {
  it('starts in title phase and transitions to playing on start()', () => {
    const engine = new PulseEngine(42);
    expect(engine.getState().phase).toBe('title');
    expect(engine.getState().score).toBe(0);

    engine.start();
    expect(engine.getState().phase).toBe('playing');
  });

  it('increases elapsedMs on step() and awards score on on-beat pulse', () => {
    const engine = new PulseEngine(42, 45000, 120);
    engine.start();
    engine.step(500); // exactly 1 beat at 120 BPM
    expect(engine.getState().elapsedMs).toBe(500);

    const res = engine.triggerPulse();
    expect(res.judgment).toBe('PERFECT');
    expect(res.points).toBeGreaterThan(0);
    expect(engine.getState().score).toBe(res.points);
    expect(engine.getState().combo).toBe(1);
  });

  it('resets state cleanly on restart()', () => {
    const engine = new PulseEngine(99);
    engine.start();
    engine.step(500);
    engine.triggerPulse();
    expect(engine.getState().score).toBeGreaterThan(0);

    engine.restart();
    expect(engine.getState().phase).toBe('playing');
    expect(engine.getState().score).toBe(0);
    expect(engine.getState().combo).toBe(0);
    expect(engine.getState().elapsedMs).toBe(0);
  });

  it('produces deterministic accentHue sequence for identical seeds', () => {
    const a = new PulseEngine(777);
    const b = new PulseEngine(777);
    a.start();
    b.start();

    a.step(500);
    b.step(500);
    a.triggerPulse();
    b.triggerPulse();

    expect(a.getState().accentHue).toBe(b.getState().accentHue);
  });
});
