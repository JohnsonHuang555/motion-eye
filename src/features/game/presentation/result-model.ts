/**
 * Result presentation model — derived only from the finished run (GameResult + its answer log) and
 * the stored best at the start of the run. No storage writes, no invented data.
 */
import type { SaveStatus } from '../application/game-controller';
import type { AnswerResult, GameResult } from '../domain/types';
import { speedMilestoneFor, type SpeedMilestone } from './milestones';

export type BestState =
  /** Saved and higher than the previous best (or the first record of this ruleset). */
  | { readonly kind: 'new-best'; readonly previous: number | null }
  /** Higher than the previous best, but the result was not saved (failed / debug). */
  | {
      readonly kind: 'new-best-unsaved';
      readonly previous: number | null;
      readonly reason: 'failed' | 'debug' | 'pending' | 'uncertain';
    }
  /** Below (or equal to) the stored best. */
  | { readonly kind: 'below'; readonly previous: number; readonly gap: number };

export interface ScorePoint {
  readonly index: number;
  readonly score: number;
  readonly outcome: AnswerResult['outcome'] | 'start';
}

export interface ResultModel {
  readonly best: BestState;
  readonly curve: readonly ScorePoint[];
  readonly fastestMs: number | null;
  readonly fastestSpeedMilestone: SpeedMilestone | null;
}

export function buildResultModel(
  result: GameResult,
  log: readonly AnswerResult[],
  previousBest: number | null,
  save: SaveStatus,
): ResultModel {
  const higher = previousBest === null || result.finalScore > previousBest;
  let best: BestState;
  if (!higher)
    best = { kind: 'below', previous: previousBest, gap: previousBest - result.finalScore };
  else if (save.status === 'saved' || save.status === 'duplicate')
    best = { kind: 'new-best', previous: previousBest };
  else
    best = {
      kind: 'new-best-unsaved',
      previous: previousBest,
      // Only a confirmed save shows the personal best as updated (Phase 2D-1: saves may be pending).
      reason:
        save.status === 'skipped-debug' || result.isDebug
          ? 'debug'
          : save.status === 'pending' || save.status === 'not-saved'
            ? 'pending'
            : save.status === 'failed' && save.error === 'uncertain'
              ? 'uncertain' // may have been saved: never claim "not saved"
              : 'failed',
    };

  const curve: ScorePoint[] = [{ index: 0, score: 0, outcome: 'start' }];
  let score = 0;
  for (const a of log) {
    score += a.pointsAwarded;
    curve.push({ index: curve.length, score, outcome: a.outcome });
  }
  const fastest = result.fastestSuccessfulBaseDurationMs;
  return {
    best,
    curve,
    fastestMs: fastest,
    fastestSpeedMilestone: fastest === null ? null : speedMilestoneFor(fastest),
  };
}
