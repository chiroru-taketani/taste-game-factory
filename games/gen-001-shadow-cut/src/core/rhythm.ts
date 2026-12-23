export type CueType = 'SNAP' | 'HOLD';

export type SilhouetteType = 'samurai' | 'bird' | 'gear' | 'crescent' | 'prism';

export type SceneNumber = 1 | 2 | 3;

export type SceneName = 'TAKE OFF' | 'SYNCOPATION' | 'CLIMAX REEL';

export interface SceneConfig {
  scene: SceneNumber;
  name: SceneName;
  bpm: number;
  startMs: number;
  endMs: number;
}

export const SCENES: readonly SceneConfig[] = [
  { scene: 1, name: 'TAKE OFF', bpm: 108, startMs: 0, endMs: 20000 },
  { scene: 2, name: 'SYNCOPATION', bpm: 114, startMs: 20000, endMs: 42000 },
  { scene: 3, name: 'CLIMAX REEL', bpm: 122, startMs: 42000, endMs: 60000 },
];

export const TOTAL_DURATION_MS = 60000;

export interface Cue {
  id: number;
  type: CueType;
  scene: SceneNumber;
  targetMs: number;
  releaseMs: number;
  precursorMs: number;
  afterSilence: boolean;
  silenceStartMs: number | null;
  silenceEndMs: number | null;
  isFirstHold: boolean;
  ghostGuide: boolean;
  silhouette: SilhouetteType;
  xNorm: number;
  yNorm: number;
  angleRad: number;
  scale: number;
  hue: number;
}

export interface SilenceWindow {
  startMs: number;
  endMs: number;
}

export interface RhythmSchedule {
  seed: number;
  cues: Cue[];
  silenceWindows: SilenceWindow[];
}

const SILHOUETTES: readonly SilhouetteType[] = [
  'samurai',
  'bird',
  'gear',
  'crescent',
  'prism',
];

/** Deterministic Mulberry32 PRNG */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getSceneAt(elapsedMs: number): SceneConfig {
  if (elapsedMs < 20000) return SCENES[0];
  if (elapsedMs < 42000) return SCENES[1];
  return SCENES[2];
}

function pickSilhouette(rng: () => number, prev: SilhouetteType | null): SilhouetteType {
  let candidate = SILHOUETTES[Math.floor(rng() * SILHOUETTES.length)];
  if (candidate === prev) {
    candidate = SILHOUETTES[(SILHOUETTES.indexOf(candidate) + 1) % SILHOUETTES.length];
  }
  return candidate;
}

/**
 * Generates the deterministic 60-second 3-act cue schedule:
 * - Scene 1 (0-20s, 108 BPM): SNAP only, varied spatial positions, silhouettes, & intervals.
 *   First cue is fixed at 1000ms for immediate 5s onboarding & Playwright smoke alignment.
 * - Scene 2 (20-42s, 114 BPM): Introduces HOLD (first HOLD is slower + ghost guide) & silence breaks.
 * - Scene 3 (42-60s, 122 BPM): Fast cutaways, double offbeat SNAPs, dramatic silence-break HOLDs.
 */
export function generateSchedule(seed: number): RhythmSchedule {
  const rng = createRng(seed);
  const cues: Cue[] = [];
  const silenceWindows: SilenceWindow[] = [];

  let id = 1;
  let prevSilhouette: SilhouetteType | null = null;

  const pushCue = (params: {
    type: CueType;
    scene: SceneNumber;
    targetMs: number;
    releaseMs: number;
    beatMs: number;
    afterSilence: boolean;
    silenceBeats?: number;
    isFirstHold?: boolean;
    xNorm?: number;
    yNorm?: number;
  }): void => {
    const silhouette = pickSilhouette(rng, prevSilhouette);
    prevSilhouette = silhouette;

    const precursorMs = Math.max(0, Math.round(params.targetMs - params.beatMs * 1.15));
    let silenceStartMs: number | null = null;
    let silenceEndMs: number | null = null;

    if (params.afterSilence) {
      const sBeats = params.silenceBeats ?? 1.25;
      silenceEndMs = Math.round(params.targetMs - 60);
      silenceStartMs = Math.max(0, Math.round(silenceEndMs - params.beatMs * sBeats));
      silenceWindows.push({ startMs: silenceStartMs, endMs: silenceEndMs });
    }

    const xNorm = params.xNorm ?? 0.24 + rng() * 0.52;
    const yNorm = params.yNorm ?? 0.30 + rng() * 0.38;
    const angleRad = (rng() - 0.5) * 1.4;
    const scale = 0.88 + rng() * 0.34;
    const hue =
      params.type === 'SNAP'
        ? Math.round(192 + rng() * 24)
        : Math.round(28 + rng() * 18);

    cues.push({
      id: id++,
      type: params.type,
      scene: params.scene,
      targetMs: Math.round(params.targetMs),
      releaseMs: Math.round(params.releaseMs),
      precursorMs,
      afterSilence: params.afterSilence,
      silenceStartMs,
      silenceEndMs,
      isFirstHold: Boolean(params.isFirstHold),
      ghostGuide: Boolean(params.isFirstHold),
      silhouette,
      xNorm,
      yNorm,
      angleRad,
      scale,
      hue,
    });
  };

  // --- SCENE 1: TAKE OFF (0 - 20,000ms, 108 BPM) ---
  const beat1 = 60000 / 108; // ~555.56ms
  // First cue at 1000ms (within 600-1500ms window) centered for instant clarity
  pushCue({
    type: 'SNAP',
    scene: 1,
    targetMs: 1000,
    releaseMs: 1000,
    beatMs: beat1,
    afterSilence: false,
    xNorm: 0.5,
    yNorm: 0.5,
  });

  const scene1Intervals = [2.0, 2.0, 1.5, 2.5, 2.0, 1.5, 2.5, 2.0, 2.0, 1.5, 2.5, 2.0, 2.0, 2.5];
  let cursor = 1000;
  let stepIdx = 0;
  while (cursor < 18200) {
    const mult = scene1Intervals[stepIdx % scene1Intervals.length];
    cursor += beat1 * mult;
    if (cursor >= 19000) break;
    const afterSilence = stepIdx === 6 || stepIdx === 11;
    pushCue({
      type: 'SNAP',
      scene: 1,
      targetMs: cursor,
      releaseMs: cursor,
      beatMs: beat1,
      afterSilence,
      silenceBeats: 1.0,
    });
    stepIdx += 1;
  }

  // --- SCENE 2: SYNCOPATION (20,000 - 42,000ms, 114 BPM) ---
  const beat2 = 60000 / 114; // ~526.32ms
  cursor = 20600;
  let firstHoldPlaced = false;
  let s2Idx = 0;

  while (cursor < 40500) {
    // First HOLD is placed early in Scene 2 with slower hold duration & ghost guide
    const shouldHold = !firstHoldPlaced || s2Idx % 3 === 2;
    if (shouldHold) {
      const isFirstHold = !firstHoldPlaced;
      firstHoldPlaced = true;
      const holdBeats = isFirstHold ? 1.85 : 1.5;
      const holdDur = beat2 * holdBeats;
      const releaseMs = cursor + holdDur;
      if (releaseMs < 41400) {
        pushCue({
          type: 'HOLD',
          scene: 2,
          targetMs: cursor,
          releaseMs,
          beatMs: beat2,
          afterSilence: !isFirstHold && s2Idx % 6 === 5,
          silenceBeats: 1.2,
          isFirstHold,
        });
        cursor = releaseMs + beat2 * (isFirstHold ? 2.2 : 1.75);
      } else {
        break;
      }
    } else {
      const afterSilence = s2Idx % 4 === 1;
      pushCue({
        type: 'SNAP',
        scene: 2,
        targetMs: cursor,
        releaseMs: cursor,
        beatMs: beat2,
        afterSilence,
        silenceBeats: 1.25,
      });
      cursor += beat2 * (s2Idx % 2 === 0 ? 1.5 : 2.0);
    }
    s2Idx += 1;
  }

  // --- SCENE 3: CLIMAX REEL (42,000 - 60,000ms, 122 BPM) ---
  const beat3 = 60000 / 122; // ~491.80ms
  cursor = 42600;
  let s3Idx = 0;

  while (cursor < 58400) {
    if (s3Idx % 4 === 2) {
      // Dramatic silence-break HOLD
      const releaseMs = cursor + beat3 * 1.5;
      if (releaseMs < 59100) {
        pushCue({
          type: 'HOLD',
          scene: 3,
          targetMs: cursor,
          releaseMs,
          beatMs: beat3,
          afterSilence: true,
          silenceBeats: 1.35,
        });
        cursor = releaseMs + beat3 * 1.6;
      } else {
        break;
      }
    } else if (s3Idx % 4 === 0 && cursor + beat3 * 0.75 < 58600) {
      // Double offbeat SNAP pair
      pushCue({
        type: 'SNAP',
        scene: 3,
        targetMs: cursor,
        releaseMs: cursor,
        beatMs: beat3,
        afterSilence: s3Idx === 0,
        silenceBeats: 1.1,
      });
      const secondMs = cursor + beat3 * 0.75;
      pushCue({
        type: 'SNAP',
        scene: 3,
        targetMs: secondMs,
        releaseMs: secondMs,
        beatMs: beat3,
        afterSilence: false,
      });
      cursor = secondMs + beat3 * 1.75;
    } else {
      pushCue({
        type: 'SNAP',
        scene: 3,
        targetMs: cursor,
        releaseMs: cursor,
        beatMs: beat3,
        afterSilence: s3Idx % 4 === 3,
        silenceBeats: 1.0,
      });
      cursor += beat3 * 1.5;
    }
    s3Idx += 1;
  }

  return {
    seed,
    cues,
    silenceWindows,
  };
}

export function isInSilenceWindow(
  schedule: RhythmSchedule,
  elapsedMs: number,
): boolean {
  for (const w of schedule.silenceWindows) {
    if (elapsedMs >= w.startMs && elapsedMs <= w.endMs) {
      return true;
    }
  }
  return false;
}
