/**
 * Motion Eye — core domain types (Phase 2A).
 *
 * The domain layer is pure TypeScript: no React, Next.js, DOM, Zustand, storage or timers.
 * Supported in Phase 2A: mode `classic`, content `number`, answer modes `choice` | `input`,
 * horizontal motion. Unions are kept open for later phases but only these members exist now.
 */

/** Identifies the rule set a result was produced with (see docs/GAME_BALANCE.md). */
export const RULESET_VERSION = 'gbs-0.1' as const;
export type RulesetVersion = typeof RULESET_VERSION;

import type { PracticeConfig } from './practice';

/** `practice` (Phase 2C) is never recorded as an official result. */
export type GameMode = 'classic' | 'practice';
export type ContentType = 'number';
export type AnswerMode = 'choice' | 'input';
export type Direction = 'ltr' | 'rtl';
export type DirectionRule = 'ltr' | 'random';
/** Practice may also fix right-to-left motion. */
export type PracticeDirectionRule = DirectionRule | 'rtl';
export type HeightRule = 'center' | 'random';

export type SessionId = string;
export type QuestionId = string;

/** Monotonic milliseconds (performance.now()-like). Never compare with wall-clock time. */
export type MonotonicMs = number;
/** Wall-clock epoch milliseconds — only for display/record timestamps, never for deadlines. */
export type EpochMs = number;

// —— Injected capabilities ————————————————————————————————————————————————

/** Seeded pseudo-random source. `next()` returns a float in [0, 1). */
export interface RandomSource {
  readonly seed: number;
  next(): number;
  /** Integer in [min, max] (inclusive). */
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
}

export type Cancel = () => void;

/** Time source + one-shot timers. Implementations: browser clock, manual test clock. */
export interface Clock {
  /** Monotonic time in ms. Used for every deadline decision. */
  now(): MonotonicMs;
  /** Wall-clock epoch ms. Only for record timestamps. */
  wallNow(): EpochMs;
  /** Runs `callback` after at least `delayMs`. May fire early or late — callers re-check `now()`. */
  schedule(delayMs: number, callback: () => void): Cancel;
}

/** Per-frame callback source (requestAnimationFrame in browsers). */
export interface FrameScheduler {
  request(callback: (frameTime: MonotonicMs) => void): Cancel;
}

// —— Difficulty & motion ————————————————————————————————————————————————

export interface DifficultySpec {
  readonly level: number;
  readonly digits: number;
  /** Base crossing time: ms for the target to travel ONE logical stage width. */
  readonly baseDurationMs: number;
  readonly direction: DirectionRule;
  readonly height: HeightRule;
  readonly answerMode: AnswerMode;
  readonly answerTimeMs: number;
}

/** How a question's target moves. Only horizontal motion exists in Phase 2A. */
export interface MotionSpec {
  readonly kind: 'horizontal';
  readonly direction: Direction;
  readonly baseDurationMs: number;
  /** 0 = top of the safe band, 1 = bottom, 0.5 = centred. */
  readonly yRatio: number;
}

export interface TargetSize {
  readonly width: number;
  readonly height: number;
}

/** Pre-computed constant-velocity path in logical stage units. */
export interface MotionPlan {
  readonly startX: number;
  readonly endX: number;
  readonly y: number;
  /** logical px per ms */
  readonly velocity: number;
  readonly distance: number;
  /** Actual travel time = (stageWidth + targetWidth) / velocity. */
  readonly travelDurationMs: number;
  readonly direction: Direction;
}

// —— Questions & answers ————————————————————————————————————————————————

interface QuestionBase {
  readonly id: QuestionId;
  readonly index: number;
  readonly level: number;
  readonly contentType: ContentType;
  /** Always a string: leading zeros are part of the answer ("0281"). */
  readonly content: string;
  readonly digits: number;
  readonly motion: MotionSpec;
  readonly answerTimeMs: number;
}

export type ChoiceOptions = readonly [string, string, string, string];

export interface ChoiceQuestion extends QuestionBase {
  readonly answerMode: 'choice';
  readonly options: ChoiceOptions;
}

export interface InputQuestion extends QuestionBase {
  readonly answerMode: 'input';
}

export type Question = ChoiceQuestion | InputQuestion;

export interface AnswerSubmission {
  readonly questionId: QuestionId;
  readonly value: string;
}

export type AnswerOutcome = 'correct' | 'wrong' | 'timeout';

export interface AnswerResult {
  readonly questionId: QuestionId;
  readonly questionIndex: number;
  readonly outcome: AnswerOutcome;
  /** null for a timeout without input. */
  readonly submitted: string | null;
  readonly expected: string;
  readonly pointsAwarded: number;
  readonly levelBefore: number;
  readonly levelAfter: number;
  readonly leveledUp: boolean;
  readonly comboAfter: number;
  readonly livesAfter: number;
  readonly baseDurationMs: number;
  readonly actualTravelMs: number | null;
  /**
   * Answer window opened → submission (ms). `null` for a time-out: only answers the player actually
   * submitted have a response time (Phase 2C, used for the practice average).
   */
  readonly responseMs: number | null;
  readonly answerMode: AnswerMode;
  /** Monotonic time of settlement. */
  readonly settledAt: MonotonicMs;
  /** True when this answer ended the run (lives reached 0). */
  readonly final: boolean;
}

// —— Session, phases & results ————————————————————————————————————————————

export interface GameConfig {
  readonly mode: GameMode;
  readonly contentType: ContentType;
  readonly seed: number;
  readonly startLevel: number;
  readonly startLives: number;
  /** Debug / harness sessions are never written to official records. */
  readonly isDebug: boolean;
  /** Debug only: forced content for upcoming questions (consumed in order). */
  readonly forcedContents?: readonly string[];
  /** Required when `mode === 'practice'` (validated with `validatePracticeConfig`). */
  readonly practice?: PracticeConfig;
}

/** Why a practice session is paused. Classic runs are never paused. */
export type PauseReason = 'user' | 'visibility-hidden' | 'stage-resized' | 'orientation-change';

export interface GameStatistics {
  readonly score: number;
  readonly level: number;
  readonly lives: number;
  readonly combo: number;
  readonly maxCombo: number;
  readonly correctCount: number;
  /** Includes time-outs (time-out is a kind of wrong answer). */
  readonly wrongCount: number;
  readonly timeoutCount: number;
  /** correct + wrong (time-outs are already inside wrong). */
  readonly totalAnswered: number;
  readonly highestPassedLevel: number;
  readonly fastestSuccessfulBaseDurationMs: number | null;
  /** Actual travel time of the question that set `fastestSuccessfulBaseDurationMs`. */
  readonly fastestSuccessfulActualTravelMs: number | null;
}

export type InterruptionReason =
  | 'user-exit'
  | 'visibility-hidden'
  | 'stage-resized'
  | 'orientation-change'
  | 'route-change'
  | 'renderer-error'
  | 'unmount';

/**
 * Game phases as a discriminated union — no free-floating booleans.
 *   IDLE → COUNTDOWN → READY → PLAYING → ANSWERING → FEEDBACK ─┬─ lives > 0 → READY
 *                                                               └─ lives = 0 → COMPLETED → GAME_OVER
 *   any active phase → INTERRUPTED (terminal)
 */
export type GamePhase =
  | { readonly name: 'IDLE' }
  | { readonly name: 'COUNTDOWN'; readonly remaining: number }
  | { readonly name: 'READY'; readonly question: Question; readonly modeSwitchNotice: boolean }
  | { readonly name: 'PLAYING'; readonly question: Question }
  | {
      readonly name: 'ANSWERING';
      readonly question: Question;
      readonly openedAt: MonotonicMs;
      readonly deadline: MonotonicMs;
      readonly actualTravelMs: number | null;
    }
  | { readonly name: 'FEEDBACK'; readonly question: Question; readonly answer: AnswerResult }
  /** Practice only: the unsettled question (if any) was voided; settled answers stay. */
  | { readonly name: 'PAUSED'; readonly reason: PauseReason; readonly pausedAt: MonotonicMs }
  | { readonly name: 'COMPLETED'; readonly result: GameResult }
  | { readonly name: 'GAME_OVER'; readonly result: GameResult }
  | { readonly name: 'INTERRUPTED'; readonly reason: InterruptionReason };

export type GamePhaseName = GamePhase['name'];

export interface GameResult {
  readonly sessionId: SessionId;
  readonly rulesetVersion: RulesetVersion;
  readonly contentType: ContentType;
  readonly mode: GameMode;
  readonly seed: number;
  readonly isDebug: boolean;
  readonly finalScore: number;
  readonly correctCount: number;
  readonly wrongCount: number;
  readonly timeoutCount: number;
  readonly totalAnswered: number;
  /** correct / totalAnswered; 0 when nothing was answered (never NaN). */
  readonly accuracy: number;
  readonly highestPassedLevel: number;
  readonly reachedLevel: number;
  readonly maxCombo: number;
  readonly fastestSuccessfulBaseDurationMs: number | null;
  readonly actualTravelDurationMs: number | null;
  /** Run length. Practice: effective time (paused intervals excluded). */
  readonly gameDurationMs: number;
  readonly startedAt: EpochMs;
  readonly completedAt: EpochMs;
}

/**
 * What is persisted per finished, non-debug run. Same fields as {@link GameResult}, but the ruleset is
 * an open string: records produced by older/newer rulesets stay valid data (P1-02).
 */
export type GameRecord = Omit<GameResult, 'rulesetVersion'> & { readonly rulesetVersion: string };

/** Career totals across every recorded run of every ruleset. Never derived from the recent list. */
export interface LifetimeStats {
  readonly totalGames: number;
  readonly totalCorrect: number;
  readonly totalWrong: number;
  readonly totalTimeout: number;
  readonly totalAnswered: number;
  readonly totalPlaytimeMs: number;
  /** Highest score of any ruleset — not comparable across rulesets; UI shows {@link RulesetBest}. */
  readonly bestScore: number;
  readonly highestPassedLevel: number;
  readonly maxCombo: number;
  readonly fastestSuccessfulBaseDurationMs: number | null;
  readonly firstCompletedAt: EpochMs | null;
  readonly lastCompletedAt: EpochMs | null;
}

/** Personal-best summary of one ruleset version. */
export interface RulesetBest {
  readonly rulesetVersion: string;
  readonly games: number;
  readonly bestScore: number;
  readonly bestScoreSessionId: SessionId;
  readonly bestScoreAt: EpochMs;
  readonly highestPassedLevel: number;
  readonly maxCombo: number;
  readonly fastestSuccessfulBaseDurationMs: number | null;
}

export type SaveOutcome =
  | { readonly status: 'saved' }
  | { readonly status: 'duplicate' }
  | { readonly status: 'skipped-debug' }
  | { readonly status: 'failed'; readonly error: StorageErrorKind };

export type StorageErrorKind =
  | 'unavailable'
  | 'quota-exceeded'
  | 'corrupted'
  | 'backup-failed'
  | 'unknown-version'
  | 'invalid-record'
  /** Phase 2D-1: local data was cleared after this run started; it is not written back. */
  | 'cleared'
  /** Phase 2D-1 review: the run has no valid save ticket (could not be read / mismatched): not saved. */
  | 'invalid-ticket'
  /** Phase 2D-1 review: the storage transaction failed or was aborted — nothing was written. */
  | 'write-failed'
  /** Phase 2D-1 review: the storage operation timed out and was aborted — nothing was written. */
  | 'timeout'
  /** Phase 2D-1 review: timed out while possibly committing — it may or may not have been saved. */
  | 'uncertain'
  | 'unknown';

export type LoadOutcome<T> =
  | { readonly status: 'ok'; readonly value: T }
  | { readonly status: 'failed'; readonly error: StorageErrorKind; readonly value: T };

export interface RecordRepository {
  save(record: GameRecord): SaveOutcome;
  /** Recent records, newest first (bounded). */
  list(): LoadOutcome<readonly GameRecord[]>;
  lifetimeStats(): LoadOutcome<LifetimeStats>;
  /** Personal best of one ruleset; `null` when that ruleset has no record yet. */
  personalBest(rulesetVersion: string): LoadOutcome<RulesetBest | null>;
  rulesetBests(): LoadOutcome<readonly RulesetBest[]>;
}

// —— Rendering ————————————————————————————————————————————————————————————

/**
 * Per-pass rendering diagnostics (debug/telemetry only — no rule depends on them in Phase 2A).
 * `frames` counts painted frames including the first; gaps are measured between painted frames
 * (the delay before the first frame is not a gap). All values are finite and ≥ 0.
 */
export interface PlaybackDiagnostics {
  readonly frames: number;
  readonly maxFrameGapMs: number;
  readonly meanFrameGapMs: number;
  /**
   * Phase 2D-1 frame-quality observables (diagnostics only — never a rule, never a penalty):
   * frame-gap counts per bucket (ms upper bounds {@link FRAME_GAP_BUCKETS_MS}, last = above), the
   * number of gaps over {@link LONG_FRAME_MS}, and actual − planned travel time.
   */
  readonly gapHistogram?: readonly number[];
  readonly longFrames?: number;
  readonly durationErrorMs?: number;
  /** Which target font the pass used (`unmanaged` when no font policy is configured). */
  readonly font: 'primary' | 'fallback' | 'unmanaged';
}

/** Upper bounds (ms) of the frame-gap histogram buckets: ≈240/144/120/90/60/30 Hz, slower, above. */
export const FRAME_GAP_BUCKETS_MS = [5, 8, 9.5, 12, 18, 35, 50] as const;
/** A gap longer than this is a "long frame" (≥ 3 refreshes missed at 60 Hz). */
export const LONG_FRAME_MS = 50;

export type PlaybackOutcome =
  | {
      readonly status: 'completed';
      readonly actualTravelMs: number;
      readonly diagnostics: PlaybackDiagnostics;
    }
  | { readonly status: 'cancelled' }
  | { readonly status: 'error'; readonly message: string };

export interface Playback {
  readonly done: Promise<PlaybackOutcome>;
  cancel(): void;
}

/**
 * Draws a moving target. The engine never touches the renderer; the application layer does.
 * Phase 2A ships one implementation (DOM transform + rAF). Canvas 2D can implement the same contract later.
 */
export interface Renderer {
  /**
   * A new session begins: per-session choices (target font) are reset and prepared early
   * (during the countdown). Results of earlier sessions must not leak into the new one.
   */
  beginSession(): void;
  /** Resolves once fonts/layout are ready; returns the target size in logical units. */
  prepare(content: string): Promise<TargetSize>;
  play(plan: MotionPlan): Playback;
  /** Clears the target (content must not remain readable after playback). */
  clear(): void;
  dispose(): void;
}

// —— Engine operation results ————————————————————————————————————————————

export type EngineRejection =
  | 'invalid-phase'
  | 'stale-session'
  | 'stale-question'
  | 'already-settled'
  | 'invalid-answer'
  | 'deadline-not-reached'
  | 'completed'
  | 'interrupted';

export type EngineResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: EngineRejection };
