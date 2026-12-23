import type { TGFAction, TGFPhase, TGFStateSnapshot } from '../../../../pipeline/contract/tgf-contract';
import {
  generateSchedule,
  getSceneAt,
  isInSilenceWindow,
  TOTAL_DURATION_MS,
  type Cue,
  type CueType,
  type RhythmSchedule,
  type SceneName,
  type SceneNumber,
  type SilhouetteType,
} from './rhythm';

export type Judgment = 'CUT!' | 'GOOD' | 'EARLY' | 'LATE' | 'MISS' | 'FAILSOFT';
export type Rank = 'S' | 'A' | 'B' | 'C' | 'NG';

export interface BestCutFrame {
  cueId: number;
  silhouette: SilhouetteType;
  angleRad: number;
  judgment: Judgment;
  actionType: CueType;
  elapsedMs: number;
  hue: number;
  scoreGain: number;
  xNorm: number;
  yNorm: number;
  afterSilence: boolean;
}

export interface ArchiveData {
  highScore: number;
  bestRank: Rank | null;
  unlockedComments: string[];
}

export interface VisualCueState extends Cue {
  status: 'upcoming' | 'holding' | 'hit' | 'missed';
  holdProgress: number;
}

export interface EngineSnapshot {
  phase: TGFPhase;
  score: number;
  combo: number;
  bestCombo: number;
  elapsedMs: number;
  durationMs: number;
  muted: boolean;
  volume: number;
  seed: number;
  scene: SceneNumber;
  sceneName: SceneName;
  bpm: number;
  lastJudgment: Judgment | null;
  lastActionType: CueType | null;
  lastJudgmentMs: number;
  ngMeter: number;
  maxNgMeter: number;
  hitstopMs: number;
  cinemaSqueeze: number;
  shatterFlash: number;
  invertFlash: number;
  ngJamMs: number;
  inSilence: boolean;
  isHolding: boolean;
  holdProgress: number;
  rank: Rank;
  directorComment: string;
  bestCuts: BestCutFrame[];
  archive: ArchiveData;
  visibleCues: VisualCueState[];
}

export interface ActionResult {
  judgment: Judgment | null;
  actionType: CueType | null;
  afterSilence: boolean;
  scoreGain: number;
  isNgTake: boolean;
}

const ARCHIVE_STORAGE_KEY = 'tgf_gen001_archive';

export const DIRECTOR_COMMENTS = {
  S: '「完璧な間合いだ。フィルムが自ら呼吸している」',
  A: '「悪くないキレだ。だが最後の休符はまだ研げる」',
  B: '「映像は繋がった。次は裏拍の刃を研いでこい」',
  C: '「とりあえず尺には収まったな。編集室で泣くのは私だ」',
  NG_EARLY: '「……フィルムが絡まった。君の指も絡まっているのか？」',
  NG_LATE: '「カット！ 今のは影ではなく時間そのものを斬り損ねたな」',
} as const;

export const TOTAL_DIRECTOR_COMMENTS = Object.keys(DIRECTOR_COMMENTS).length;

const SNAP_CUT_WINDOW_MS = 85;
const SNAP_GOOD_WINDOW_MS = 165;
const SNAP_EDGE_WINDOW_MS = 230;

const HOLD_PRESS_WINDOW_MS = 190;
const HOLD_CUT_WINDOW_MS = 110;
const HOLD_GOOD_WINDOW_MS = 200;
const HOLD_LATE_WINDOW_MS = 280;

const MAX_NG_METER = 5;

function loadArchive(): ArchiveData {
  try {
    if (typeof globalThis.localStorage === 'undefined') {
      return { highScore: 0, bestRank: null, unlockedComments: [] };
    }
    const raw = globalThis.localStorage.getItem(ARCHIVE_STORAGE_KEY);
    if (!raw) {
      return { highScore: 0, bestRank: null, unlockedComments: [] };
    }
    const parsed = JSON.parse(raw) as Partial<ArchiveData>;
    return {
      highScore: typeof parsed.highScore === 'number' ? parsed.highScore : 0,
      bestRank: parsed.bestRank ?? null,
      unlockedComments: Array.isArray(parsed.unlockedComments)
        ? parsed.unlockedComments.filter((c): c is string => typeof c === 'string')
        : [],
    };
  } catch {
    return { highScore: 0, bestRank: null, unlockedComments: [] };
  }
}

function saveArchive(archive: ArchiveData): void {
  try {
    if (typeof globalThis.localStorage === 'undefined') return;
    globalThis.localStorage.setItem(ARCHIVE_STORAGE_KEY, JSON.stringify(archive));
  } catch {
    // Ignore storage quota or headless security errors
  }
}

const RANK_ORDER: Record<Rank, number> = { S: 4, A: 3, B: 2, C: 1, NG: 0 };

export class ShadowCutEngine {
  private seed: number;
  private schedule: RhythmSchedule;
  private phase: TGFPhase = 'title';
  private score = 0;
  private combo = 0;
  private bestCombo = 0;
  private elapsedMs = 0;
  private muted = false;
  private volume = 0.8;

  private lastJudgment: Judgment | null = null;
  private lastActionType: CueType | null = null;
  private lastJudgmentMs = -9999;

  private ngMeter = 0;
  private hitstopMs = 0;
  private cinemaSqueeze = 0;
  private shatterFlash = 0;
  private invertFlash = 0;
  private ngJamMs = 0;

  private activeHoldCueId: number | null = null;
  private cueStates = new Map<number, 'upcoming' | 'holding' | 'hit' | 'missed'>();
  private bestCuts: BestCutFrame[] = [];
  private rank: Rank = 'C';
  private directorComment = '';
  private archive: ArchiveData;

  private totalCuesAttempted = 0;
  private totalCuesHit = 0;

  constructor(seed = 16001) {
    this.seed = seed >>> 0;
    this.schedule = generateSchedule(this.seed);
    this.archive = loadArchive();
    this.resetCueStates();
  }

  private resetCueStates(): void {
    this.cueStates.clear();
    for (const cue of this.schedule.cues) {
      this.cueStates.set(cue.id, 'upcoming');
    }
  }

  public start(): void {
    this.schedule = generateSchedule(this.seed);
    this.resetCueStates();
    this.phase = 'playing';
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.elapsedMs = 0;
    this.lastJudgment = null;
    this.lastActionType = null;
    this.lastJudgmentMs = -9999;
    this.ngMeter = 0;
    this.hitstopMs = 0;
    this.cinemaSqueeze = 0;
    this.shatterFlash = 0;
    this.invertFlash = 0;
    this.ngJamMs = 0;
    this.activeHoldCueId = null;
    this.bestCuts = [];
    this.rank = 'C';
    this.directorComment = '';
    this.totalCuesAttempted = 0;
    this.totalCuesHit = 0;
  }

  public restart(): void {
    this.start();
  }

  public setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
  }

  public setSeed(seed: number): void {
    this.seed = seed >>> 0;
    this.schedule = generateSchedule(this.seed);
    this.resetCueStates();
  }

  public getSchedule(): RhythmSchedule {
    return this.schedule;
  }

  public step(dtMs: number): { missedCues: Cue[]; finished: boolean } {
    const dt = Math.max(0, dtMs);
    const missedCues: Cue[] = [];

    // Decay visual timers
    if (this.hitstopMs > 0) this.hitstopMs = Math.max(0, this.hitstopMs - dt);
    if (this.ngJamMs > 0) this.ngJamMs = Math.max(0, this.ngJamMs - dt);
    if (this.shatterFlash > 0) this.shatterFlash = Math.max(0, this.shatterFlash - dt / 260);
    if (this.invertFlash > 0) this.invertFlash = Math.max(0, this.invertFlash - dt / 180);

    const targetSqueeze = this.activeHoldCueId !== null ? 0.55 : 0;
    if (this.cinemaSqueeze > targetSqueeze) {
      this.cinemaSqueeze = Math.max(targetSqueeze, this.cinemaSqueeze - dt / 360);
    } else if (this.cinemaSqueeze < targetSqueeze) {
      this.cinemaSqueeze = Math.min(targetSqueeze, this.cinemaSqueeze + dt / 180);
    }

    if (this.phase !== 'playing') {
      return { missedCues, finished: false };
    }

    this.elapsedMs = Math.min(TOTAL_DURATION_MS, this.elapsedMs + dt);

    // Check missed cues
    for (const cue of this.schedule.cues) {
      const status = this.cueStates.get(cue.id);
      if (status === 'upcoming') {
        const deadline =
          cue.type === 'SNAP'
            ? cue.targetMs + SNAP_EDGE_WINDOW_MS
            : cue.targetMs + HOLD_PRESS_WINDOW_MS;
        if (this.elapsedMs > deadline) {
          this.cueStates.set(cue.id, 'missed');
          this.applyMiss(cue);
          missedCues.push(cue);
          if (this.phase !== 'playing') break;
        }
      } else if (status === 'holding') {
        if (this.elapsedMs > cue.releaseMs + HOLD_LATE_WINDOW_MS) {
          this.cueStates.set(cue.id, 'missed');
          this.activeHoldCueId = null;
          this.applyMiss(cue);
          missedCues.push(cue);
          if (this.phase !== 'playing') break;
        }
      }
    }

    if (this.phase === 'playing' && this.elapsedMs >= TOTAL_DURATION_MS) {
      this.finishClear();
      return { missedCues, finished: true };
    }

    return { missedCues, finished: this.phase !== 'playing' };
  }

  public pressDown(): ActionResult {
    if (this.phase !== 'playing') {
      return { judgment: null, actionType: null, afterSilence: false, scoreGain: 0, isNgTake: false };
    }

    // Already holding a cue
    if (this.activeHoldCueId !== null) {
      return { judgment: null, actionType: null, afterSilence: false, scoreGain: 0, isNgTake: false };
    }

    // Find closest upcoming cue within judgment window
    let bestCue: Cue | null = null;
    let bestAbsDiff = Infinity;

    for (const cue of this.schedule.cues) {
      if (this.cueStates.get(cue.id) !== 'upcoming') continue;
      const diff = this.elapsedMs - cue.targetMs;
      const maxWin = cue.type === 'SNAP' ? SNAP_EDGE_WINDOW_MS : HOLD_PRESS_WINDOW_MS;
      if (Math.abs(diff) <= maxWin && Math.abs(diff) < bestAbsDiff) {
        bestAbsDiff = Math.abs(diff);
        bestCue = cue;
      }
    }

    if (!bestCue) {
      return { judgment: null, actionType: null, afterSilence: false, scoreGain: 0, isNgTake: false };
    }

    if (bestCue.type === 'HOLD') {
      this.cueStates.set(bestCue.id, 'holding');
      this.activeHoldCueId = bestCue.id;
      this.lastActionType = 'HOLD';
      return {
        judgment: null,
        actionType: 'HOLD',
        afterSilence: bestCue.afterSilence,
        scoreGain: 0,
        isNgTake: false,
      };
    }

    // SNAP cut judgment
    const diff = this.elapsedMs - bestCue.targetMs;
    const absDiff = Math.abs(diff);
    let judgment: Judgment;
    if (absDiff <= SNAP_CUT_WINDOW_MS) {
      judgment = 'CUT!';
    } else if (absDiff <= SNAP_GOOD_WINDOW_MS) {
      judgment = 'GOOD';
    } else {
      judgment = diff < 0 ? 'EARLY' : 'LATE';
    }

    this.cueStates.set(bestCue.id, 'hit');
    const scoreGain = this.applyHit(bestCue, judgment);
    return {
      judgment,
      actionType: 'SNAP',
      afterSilence: bestCue.afterSilence,
      scoreGain,
      isNgTake: false,
    };
  }

  public releaseUp(): ActionResult {
    if (this.phase !== 'playing' || this.activeHoldCueId === null) {
      return { judgment: null, actionType: null, afterSilence: false, scoreGain: 0, isNgTake: false };
    }

    const cue = this.schedule.cues.find((c) => c.id === this.activeHoldCueId);
    this.activeHoldCueId = null;
    if (!cue) {
      return { judgment: null, actionType: null, afterSilence: false, scoreGain: 0, isNgTake: false };
    }

    const diff = this.elapsedMs - cue.releaseMs;
    const absDiff = Math.abs(diff);

    let judgment: Judgment;
    if (diff < -HOLD_GOOD_WINDOW_MS) {
      // Fail-soft: early release becomes a light SNAP-like cut instead of harsh MISS
      judgment = 'FAILSOFT';
    } else if (absDiff <= HOLD_CUT_WINDOW_MS) {
      judgment = 'CUT!';
    } else if (absDiff <= HOLD_GOOD_WINDOW_MS) {
      judgment = 'GOOD';
    } else {
      judgment = 'LATE';
    }

    this.cueStates.set(cue.id, 'hit');
    const scoreGain = this.applyHit(cue, judgment);
    return {
      judgment,
      actionType: 'HOLD',
      afterSilence: cue.afterSilence,
      scoreGain,
      isNgTake: false,
    };
  }

  private applyHit(cue: Cue, judgment: Judgment): number {
    this.totalCuesAttempted += 1;
    this.totalCuesHit += 1;
    this.lastJudgment = judgment;
    this.lastActionType = cue.type;
    this.lastJudgmentMs = this.elapsedMs;

    if (judgment === 'CUT!' || judgment === 'GOOD') {
      this.combo += 1;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.ngMeter = Math.max(0, this.ngMeter - 0.25);
    } else if (judgment === 'FAILSOFT') {
      // Fail-soft keeps flow alive without breaking combo or adding NG
      this.combo = Math.max(1, this.combo);
    } else {
      this.combo = 0;
    }

    const base =
      judgment === 'CUT!'
        ? 300
        : judgment === 'GOOD'
          ? 200
          : judgment === 'FAILSOFT'
            ? 80
            : 100;
    const holdBonus = cue.type === 'HOLD' && judgment !== 'FAILSOFT' ? 1.5 : 1.0;
    const silenceBonus = cue.afterSilence ? 1.35 : 1.0;
    const comboMult = 1 + Math.min(this.combo, 20) * 0.04;
    const scoreGain = Math.round(base * holdBonus * silenceBonus * comboMult);
    this.score += scoreGain;

    // Tiered impact: SNAP is crisp 20ms; HOLD release or afterSilence triggers 60ms + black bar + shatter
    const isMajorImpact =
      (cue.type === 'HOLD' && (judgment === 'CUT!' || judgment === 'GOOD')) ||
      cue.afterSilence;

    if (isMajorImpact) {
      this.hitstopMs = 60;
      this.cinemaSqueeze = 1.0;
      this.shatterFlash = 1.0;
      if (cue.scene === 3 || cue.afterSilence) {
        this.invertFlash = 1.0;
      }
    } else {
      this.hitstopMs = 20;
      this.shatterFlash = 0.35;
    }

    this.recordBestCut(cue, judgment, scoreGain);
    return scoreGain;
  }

  private applyMiss(cue: Cue): void {
    this.totalCuesAttempted += 1;
    this.lastJudgment = 'MISS';
    this.lastActionType = cue.type;
    this.lastJudgmentMs = this.elapsedMs;
    this.combo = 0;
    this.ngMeter = Math.min(MAX_NG_METER, this.ngMeter + 1);
    this.ngJamMs = 280;

    if (this.ngMeter >= MAX_NG_METER) {
      this.finishGameOver();
    }
  }

  private recordBestCut(cue: Cue, judgment: Judgment, scoreGain: number): void {
    const frame: BestCutFrame = {
      cueId: cue.id,
      silhouette: cue.silhouette,
      angleRad: cue.angleRad,
      judgment,
      actionType: cue.type,
      elapsedMs: this.elapsedMs,
      hue: cue.hue,
      scoreGain,
      xNorm: cue.xNorm,
      yNorm: cue.yNorm,
      afterSilence: cue.afterSilence,
    };

    const next = [...this.bestCuts, frame];
    next.sort((a, b) => b.scoreGain - a.scoreGain);
    this.bestCuts = next.slice(0, 3);
  }

  private finishClear(): void {
    this.phase = 'clear';
    this.activeHoldCueId = null;

    const hitRate = this.totalCuesAttempted > 0 ? this.totalCuesHit / this.totalCuesAttempted : 0;
    if (hitRate >= 0.88 && this.score >= 8500) {
      this.rank = 'S';
      this.directorComment = DIRECTOR_COMMENTS.S;
    } else if (hitRate >= 0.72 && this.score >= 5500) {
      this.rank = 'A';
      this.directorComment = DIRECTOR_COMMENTS.A;
    } else if (hitRate >= 0.5) {
      this.rank = 'B';
      this.directorComment = DIRECTOR_COMMENTS.B;
    } else {
      this.rank = 'C';
      this.directorComment = DIRECTOR_COMMENTS.C;
    }

    this.persistResult();
  }

  private finishGameOver(): void {
    this.phase = 'gameover';
    this.activeHoldCueId = null;
    this.rank = 'NG';
    this.ngJamMs = 900;
    this.directorComment =
      this.elapsedMs < 20000 ? DIRECTOR_COMMENTS.NG_EARLY : DIRECTOR_COMMENTS.NG_LATE;

    this.persistResult();
  }

  private persistResult(): void {
    const unlocked = new Set(this.archive.unlockedComments);
    if (this.directorComment) {
      unlocked.add(this.directorComment);
    }

    const bestRank =
      !this.archive.bestRank || RANK_ORDER[this.rank] > RANK_ORDER[this.archive.bestRank]
        ? this.rank
        : this.archive.bestRank;

    this.archive = {
      highScore: Math.max(this.archive.highScore, this.score),
      bestRank,
      unlockedComments: Array.from(unlocked),
    };
    saveArchive(this.archive);
  }

  public getSnapshot(): EngineSnapshot {
    const sceneCfg = getSceneAt(this.elapsedMs);
    const inSilence = isInSilenceWindow(this.schedule, this.elapsedMs);

    let holdProgress = 0;
    if (this.activeHoldCueId !== null) {
      const activeCue = this.schedule.cues.find((c) => c.id === this.activeHoldCueId);
      if (activeCue) {
        const dur = Math.max(1, activeCue.releaseMs - activeCue.targetMs);
        holdProgress = Math.max(0, Math.min(1.3, (this.elapsedMs - activeCue.targetMs) / dur));
      }
    }

    const visibleCues: VisualCueState[] = [];
    for (const cue of this.schedule.cues) {
      const status = this.cueStates.get(cue.id) ?? 'upcoming';
      const showStart = cue.precursorMs - 320;
      const showEnd = cue.releaseMs + 340;
      if (this.elapsedMs >= showStart && this.elapsedMs <= showEnd && status !== 'hit') {
        const dur = Math.max(1, cue.releaseMs - cue.targetMs);
        const cueHoldProg =
          status === 'holding'
            ? Math.max(0, Math.min(1.3, (this.elapsedMs - cue.targetMs) / dur))
            : 0;
        visibleCues.push({
          ...cue,
          status,
          holdProgress: cueHoldProg,
        });
      }
    }

    return {
      phase: this.phase,
      score: this.score,
      combo: this.combo,
      bestCombo: this.bestCombo,
      elapsedMs: this.elapsedMs,
      durationMs: TOTAL_DURATION_MS,
      muted: this.muted,
      volume: this.volume,
      seed: this.seed,
      scene: sceneCfg.scene,
      sceneName: sceneCfg.name,
      bpm: sceneCfg.bpm,
      lastJudgment: this.lastJudgment,
      lastActionType: this.lastActionType,
      lastJudgmentMs: this.lastJudgmentMs,
      ngMeter: this.ngMeter,
      maxNgMeter: MAX_NG_METER,
      hitstopMs: this.hitstopMs,
      cinemaSqueeze: this.cinemaSqueeze,
      shatterFlash: this.shatterFlash,
      invertFlash: this.invertFlash,
      ngJamMs: this.ngJamMs,
      inSilence,
      isHolding: this.activeHoldCueId !== null,
      holdProgress,
      rank: this.rank,
      directorComment: this.directorComment,
      bestCuts: [...this.bestCuts],
      archive: {
        highScore: this.archive.highScore,
        bestRank: this.archive.bestRank,
        unlockedComments: [...this.archive.unlockedComments],
      },
      visibleCues,
    };
  }

  /** Exposed for window.__TGF__.getState() */
  public getState(): TGFStateSnapshot {
    const snap = this.getSnapshot();
    return {
      phase: snap.phase,
      score: snap.score,
      elapsedMs: snap.elapsedMs,
      muted: snap.muted,
      seed: snap.seed,
      meta: {
        scene: snap.scene,
        sceneName: snap.sceneName,
        combo: snap.combo,
        bestCombo: snap.bestCombo,
        lastJudgment: snap.lastJudgment,
        lastActionType: snap.lastActionType,
        bestCutsCount: snap.bestCuts.length,
        rank: snap.rank,
        ngMeter: snap.ngMeter,
        unlockedCommentsCount: snap.archive.unlockedComments.length,
      },
    };
  }

  /** Deterministic action sequence for Playwright smoke test */
  public getRecommendedActions(): TGFAction[] {
    const firstCue = this.schedule.cues[0];
    const targetWait = firstCue ? Math.max(200, firstCue.targetMs - 40) : 960;
    return [
      { type: 'wait', durationMs: targetWait },
      { type: 'key', code: 'Space', key: 'Space' },
      { type: 'wait', durationMs: 260 },
    ];
  }
}
