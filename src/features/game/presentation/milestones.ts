/**
 * Visual-only milestones (Phase 2B §10). They add NO points and change NO rule — the combo
 * multiplier cap (×1.5) and scoring stay in domain/scoring.ts. Pure functions, unit-tested.
 */
import type { AnswerResult } from '../domain/types';

/** Combo counts that get a celebration chip. */
export const COMBO_MILESTONES = [5, 10, 20, 30] as const;
/** Base-duration thresholds (ms) for "read at under X s" chips, fastest last. */
export const SPEED_MILESTONES_MS = [1000, 800, 600] as const;

export type SpeedMilestone = (typeof SPEED_MILESTONES_MS)[number];

export interface MilestoneEvents {
  readonly comboMilestone: number | null;
  /** Fastest threshold crossed for the first time in this run by this answer. */
  readonly speedMilestone: SpeedMilestone | null;
  /** Score passed the stored personal best for the first time in this run. */
  readonly newPersonalBest: boolean;
}

export interface MilestoneState {
  readonly seen: ReadonlyMap<string, MilestoneEvents>;
  readonly bestSpeed: SpeedMilestone | null;
  readonly personalBestShown: boolean;
}

export const INITIAL_MILESTONES: MilestoneState = {
  seen: new Map(),
  bestSpeed: null,
  personalBestShown: false,
};

const NONE: MilestoneEvents = {
  comboMilestone: null,
  speedMilestone: null,
  newPersonalBest: false,
};

/** Fastest speed threshold a successful answer qualifies for (or null). */
export function speedMilestoneFor(baseDurationMs: number): SpeedMilestone | null {
  let hit: SpeedMilestone | null = null;
  for (const ms of SPEED_MILESTONES_MS) if (baseDurationMs <= ms) hit = ms;
  return hit;
}

/**
 * Records the milestones of one settled answer. Idempotent per question id (re-renders and repeated
 * snapshots never trigger a second chip). `previousBest` is the stored best of the current ruleset at
 * the start of the run (null = no record yet → no in-game "new best" chip).
 */
export function trackMilestones(
  state: MilestoneState,
  answer: AnswerResult,
  scoreAfter: number,
  previousBest: number | null,
): { state: MilestoneState; events: MilestoneEvents } {
  const known = state.seen.get(answer.questionId);
  if (known) return { state, events: known };
  if (answer.outcome !== 'correct') {
    const seen = new Map(state.seen).set(answer.questionId, NONE);
    return { state: { ...state, seen }, events: NONE };
  }
  const combo = (COMBO_MILESTONES as readonly number[]).includes(answer.comboAfter)
    ? answer.comboAfter
    : null;
  const speed = speedMilestoneFor(answer.baseDurationMs);
  const newSpeed =
    speed !== null && (state.bestSpeed === null || speed < state.bestSpeed) ? speed : null;
  const newBest = !state.personalBestShown && previousBest !== null && scoreAfter > previousBest;
  const events: MilestoneEvents = {
    comboMilestone: combo,
    speedMilestone: newSpeed,
    newPersonalBest: newBest,
  };
  return {
    state: {
      seen: new Map(state.seen).set(answer.questionId, events),
      bestSpeed: newSpeed ?? state.bestSpeed,
      personalBestShown: state.personalBestShown || newBest,
    },
    events,
  };
}
