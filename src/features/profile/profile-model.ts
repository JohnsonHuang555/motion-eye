/**
 * Profile / History presentation logic (Phase 2C) — pure functions over REAL stored data only.
 *
 * Sources: `lifetimeStats` (career totals, never derived from the bounded recent list),
 * `rulesetBests` (per-ruleset bests), `records` (≤ 200 most recent full records — the only source of
 * charts and history rows). Nothing is estimated or back-filled.
 */
import type { GameRecord, LifetimeStats } from '@/features/game/domain/types';

/** Career accuracy = totalCorrect / totalAnswered (NOT the mean of per-run accuracies). */
export function careerAccuracy(s: LifetimeStats): number | null {
  return s.totalAnswered === 0 ? null : s.totalCorrect / s.totalAnswered;
}

export type TrendMetric = 'score' | 'accuracy' | 'level' | 'combo';
export type TrendRange = 10 | 20 | 50 | 100 | 'all';
export const TREND_RANGES: readonly TrendRange[] = [10, 20, 50, 100, 'all'];

export interface TrendPoint {
  readonly value: number;
  readonly completedAt: number;
  readonly sessionId: string;
}

const metricOf = (r: GameRecord, m: TrendMetric): number =>
  m === 'score'
    ? r.finalScore
    : m === 'accuracy'
      ? r.accuracy
      : m === 'level'
        ? r.highestPassedLevel
        : r.maxCombo;

/**
 * Oldest → newest series of one ruleset (scores of different rulesets are never joined into one line).
 * `ruleset === null` means "all rulesets" and is only offered for non-score metrics.
 */
export function trendSeries(
  records: readonly GameRecord[],
  metric: TrendMetric,
  range: TrendRange,
  ruleset: string | null,
): TrendPoint[] {
  const pool = records
    .filter((r) => ruleset === null || r.rulesetVersion === ruleset)
    .slice()
    .sort((a, b) => a.completedAt - b.completedAt);
  const recent = range === 'all' ? pool : pool.slice(-range);
  return recent.map((r) => ({
    value: metricOf(r, metric),
    completedAt: r.completedAt,
    sessionId: r.sessionId,
  }));
}

export type HistorySort = 'newest' | 'oldest' | 'score' | 'accuracy';

export function sortHistory(
  records: readonly GameRecord[],
  sort: HistorySort,
  ruleset: string | null,
): GameRecord[] {
  const list = records.filter((r) => ruleset === null || r.rulesetVersion === ruleset).slice();
  const byNew = (a: GameRecord, b: GameRecord) => b.completedAt - a.completedAt;
  switch (sort) {
    case 'oldest':
      return list.sort((a, b) => a.completedAt - b.completedAt);
    case 'score':
      return list.sort((a, b) => b.finalScore - a.finalScore || byNew(a, b));
    case 'accuracy':
      return list.sort((a, b) => b.accuracy - a.accuracy || byNew(a, b));
    default:
      return list.sort(byNew);
  }
}

/** Ruleset ids present in the records, current first, then newest-looking ids. */
export function rulesetsOf(records: readonly GameRecord[], current: string): string[] {
  const ids = new Set(records.map((r) => r.rulesetVersion));
  ids.add(current);
  return [
    current,
    ...[...ids]
      .filter((x) => x !== current)
      .sort()
      .reverse(),
  ];
}

export type MilestoneId =
  | 'games-1'
  | 'games-10'
  | 'games-50'
  | 'games-100'
  | 'level-7'
  | 'level-15'
  | 'level-21'
  | 'combo-10'
  | 'combo-20'
  | 'speed-1000'
  | 'speed-800'
  | 'speed-600';

export interface Milestone {
  readonly id: MilestoneId;
  readonly achieved: boolean;
  /** For count milestones: current / target (display only). */
  readonly progress: { readonly current: number; readonly target: number } | null;
}

/**
 * Milestones derivable from lifetime statistics. Only achieved / not achieved — the date of first
 * achievement was never stored, so none is shown (never invented).
 */
export function milestones(s: LifetimeStats): Milestone[] {
  const count = (id: MilestoneId, current: number, target: number): Milestone => ({
    id,
    achieved: current >= target,
    progress: { current: Math.min(current, target), target },
  });
  const fastest = s.fastestSuccessfulBaseDurationMs;
  const speed = (id: MilestoneId, ms: number): Milestone => ({
    id,
    achieved: fastest !== null && fastest < ms,
    progress: null,
  });
  return [
    count('games-1', s.totalGames, 1),
    count('games-10', s.totalGames, 10),
    count('games-50', s.totalGames, 50),
    count('games-100', s.totalGames, 100),
    count('level-7', s.highestPassedLevel, 7),
    count('level-15', s.highestPassedLevel, 15),
    count('level-21', s.highestPassedLevel, 21),
    count('combo-10', s.maxCombo, 10),
    count('combo-20', s.maxCombo, 20),
    speed('speed-1000', 1000),
    speed('speed-800', 800),
    speed('speed-600', 600),
  ];
}
