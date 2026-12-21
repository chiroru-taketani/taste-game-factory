export type TGFPhase = 'title' | 'playing' | 'gameover' | 'clear';

export interface TGFStateSnapshot {
  phase: TGFPhase;
  score: number;
  elapsedMs: number;
  muted: boolean;
  seed: number;
  meta?: Record<string, unknown>;
}

export interface TGFAction {
  type: 'key' | 'click' | 'wait';
  key?: string;
  code?: string;
  selector?: string;
  durationMs?: number;
}

export interface TGFDebugHandle {
  getState: () => TGFStateSnapshot;
  start: () => void;
  restart: () => void;
  setMuted: (muted: boolean) => void;
  setSeed: (seed: number) => void;
  getRecommendedActions?: () => TGFAction[];
}

declare global {
  interface Window {
    __TGF__?: TGFDebugHandle;
  }
}
