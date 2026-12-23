import { describe, expect, it } from 'vitest';
import { ShadowCutEngine } from './engine';
import { generateSchedule } from './rhythm';

function advanceToCue(engine: ShadowCutEngine, targetCueId: number): void {
  let prevMs = 0;
  for (const cue of engine.getSchedule().cues) {
    if (cue.id === targetCueId) {
      const dt = cue.targetMs - prevMs;
      if (dt > 0) engine.step(dt);
      return;
    }
    const dt = cue.targetMs - prevMs;
    if (dt > 0) engine.step(dt);
    prevMs = cue.targetMs;
    engine.pressDown();
    if (cue.type === 'HOLD') {
      const holdDt = cue.releaseMs - prevMs;
      if (holdDt > 0) engine.step(holdDt);
      prevMs = cue.releaseMs;
      engine.releaseUp();
    }
  }
}

describe('ShadowCutEngine', () => {
  it('generates deterministic schedules for the same seed', () => {
    const a = generateSchedule(16001);
    const b = generateSchedule(16001);
    const c = generateSchedule(99999);

    expect(a.cues.length).toBeGreaterThan(20);
    expect(a.cues).toEqual(b.cues);
    expect(a.cues[2].xNorm).not.toBe(c.cues[2].xNorm);
  });

  it('structures 3 scenes: Scene 1 SNAP-only with variations, Scene 2 HOLD + silence, Scene 3 CLIMAX', () => {
    const schedule = generateSchedule(16001);
    const s1 = schedule.cues.filter((c) => c.scene === 1);
    const s2 = schedule.cues.filter((c) => c.scene === 2);
    const s3 = schedule.cues.filter((c) => c.scene === 3);

    expect(s1.length).toBeGreaterThan(5);
    expect(s1.every((c) => c.type === 'SNAP')).toBe(true);
    expect(s1[0].targetMs).toBe(1000);

    // Scene 2 introduces HOLD with ghostGuide on first HOLD and silence breaks
    const s2Holds = s2.filter((c) => c.type === 'HOLD');
    expect(s2Holds.length).toBeGreaterThan(0);
    expect(s2Holds[0].isFirstHold).toBe(true);
    expect(s2Holds[0].ghostGuide).toBe(true);
    expect(schedule.silenceWindows.length).toBeGreaterThan(2);
    expect(s3.length).toBeGreaterThan(4);
  });

  it('judges SNAP within wide window and applies tiered hitstop (20ms normal, 60ms afterSilence)', () => {
    const engine = new ShadowCutEngine(16001);
    engine.start();

    // First cue is at 1000ms
    engine.step(970);
    const res = engine.pressDown();
    expect(res.judgment).toBe('CUT!');
    expect(res.scoreGain).toBeGreaterThan(0);
    expect(engine.getSnapshot().hitstopMs).toBe(20);
    expect(engine.getState().meta?.lastJudgment).toBe('CUT!');
    expect(engine.getState().meta?.lastActionType).toBe('SNAP');

    // Find an afterSilence cue and verify 60ms hitstop
    const silenceCue = engine.getSchedule().cues.find((c) => c.type === 'SNAP' && c.afterSilence);
    expect(silenceCue).toBeDefined();
    const engine2 = new ShadowCutEngine(16001);
    engine2.start();
    advanceToCue(engine2, silenceCue!.id);
    const res2 = engine2.pressDown();
    expect(res2.judgment).toBe('CUT!');
    expect(engine2.getSnapshot().hitstopMs).toBe(60);
    expect(engine2.getSnapshot().cinemaSqueeze).toBe(1.0);
  });

  it('handles HOLD & RELEASE with 60ms hitstop and fail-soft early release', () => {
    const engine = new ShadowCutEngine(16001);
    engine.start();

    const firstHold = engine.getSchedule().cues.find((c) => c.type === 'HOLD');
    expect(firstHold).toBeDefined();

    // Advance to HOLD start
    advanceToCue(engine, firstHold!.id);
    const pressRes = engine.pressDown();
    expect(pressRes.actionType).toBe('HOLD');
    expect(engine.getSnapshot().isHolding).toBe(true);

    // Release on target releaseMs
    engine.step(firstHold!.releaseMs - firstHold!.targetMs);
    const relRes = engine.releaseUp();
    expect(relRes.judgment).toBe('CUT!');
    expect(engine.getSnapshot().hitstopMs).toBe(60);

    // Now test fail-soft on early release
    const engineEarly = new ShadowCutEngine(16001);
    engineEarly.start();
    advanceToCue(engineEarly, firstHold!.id);
    engineEarly.pressDown();
    engineEarly.step(120); // Too early
    const earlyRes = engineEarly.releaseUp();
    expect(earlyRes.judgment).toBe('FAILSOFT');
    expect(earlyRes.scoreGain).toBeGreaterThan(0);
  });

  it('triggers NG Take gameover with surreal director comment after 5 misses', () => {
    const engine = new ShadowCutEngine(16001);
    engine.start();

    // Advance without any input until gameover
    for (let t = 0; t < 30000; t += 200) {
      engine.step(200);
      if (engine.getSnapshot().phase === 'gameover') break;
    }

    const snap = engine.getSnapshot();
    expect(snap.phase).toBe('gameover');
    expect(snap.rank).toBe('NG');
    expect(snap.directorComment.length).toBeGreaterThan(0);
  });

  it('records up to 3 bestCuts and reaches clear at 60s when hitting cues', () => {
    const engine = new ShadowCutEngine(16001);
    engine.start();

    const cues = engine.getSchedule().cues;
    let prevMs = 0;

    for (const cue of cues) {
      const dt = cue.targetMs - prevMs;
      if (dt > 0) engine.step(dt);
      prevMs = cue.targetMs;

      engine.pressDown();
      if (cue.type === 'HOLD') {
        const holdDt = cue.releaseMs - prevMs;
        if (holdDt > 0) engine.step(holdDt);
        prevMs = cue.releaseMs;
        engine.releaseUp();
      }
    }

    engine.step(60000 - prevMs + 50);
    const snap = engine.getSnapshot();
    expect(snap.phase).toBe('clear');
    expect(snap.bestCuts.length).toBe(3);
    expect(['S', 'A', 'B', 'C']).toContain(snap.rank);
    expect(snap.directorComment.length).toBeGreaterThan(0);
  });

  it('aligns getRecommendedActions with the first SNAP cue to score > 0', () => {
    const engine = new ShadowCutEngine(16001);
    engine.start();
    const actions = engine.getRecommendedActions();

    expect(actions.length).toBeGreaterThanOrEqual(2);
    for (const act of actions) {
      if (act.type === 'wait' && act.durationMs) {
        engine.step(act.durationMs);
      } else if (act.type === 'key') {
        engine.pressDown();
        engine.releaseUp();
      }
    }

    const state = engine.getState();
    expect(state.score).toBeGreaterThan(0);
    expect(state.meta?.lastJudgment).toBe('CUT!');
  });
});
