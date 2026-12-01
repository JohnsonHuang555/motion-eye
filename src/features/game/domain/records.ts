/**
 * Pure record rules: structural/consistency validation of persisted records and lifetime statistics,
 * and incremental aggregation. Storage-agnostic (used by the LocalStorage repository and tests).
 *
 * Validation is deliberately ruleset-agnostic (P1-02 / P2-03): it checks invariants that hold for any
 * ruleset (non-negative integers, totals add up, timestamps ordered …) and never GBS-specific numbers
 * such as level caps, digit counts or score formulas — older/newer rulesets must stay readable.
 */
import type { GameRecord, LifetimeStats, RulesetBest } from './types';

/** Accepted ruleset identifiers: short lowercase tokens such as `gbs-0.1`. */
export const RULESET_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,31}$/;
/** Sanity bound only (not a game rule): rejects absurd values from tampering/corruption. */
export const MAX_SANE_LEVEL = 100_000;
const MAX_EPOCH_MS = 8.64e15;
const ACCURACY_TOLERANCE = 1e-6;

export type Validation<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly string[] };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isNonNegInt = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const isNonNegFinite = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isPositiveFiniteOrNull = (v: unknown): v is number | null =>
  v === null || (typeof v === 'number' && Number.isFinite(v) && v > 0);
const isEpoch = (v: unknown): v is number => isNonNegFinite(v) && v <= MAX_EPOCH_MS;
const isEpochOrNull = (v: unknown): v is number | null => v === null || isEpoch(v);

export function validateRecord(v: unknown): Validation<GameRecord> {
  if (!isObject(v)) return { ok: false, issues: ['not an object'] };
  const issues: string[] = [];
  const need = (cond: boolean, issue: string) => {
    if (!cond) issues.push(issue);
  };

  need(
    typeof v.sessionId === 'string' && v.sessionId.length > 0 && v.sessionId.length <= 128,
    'sessionId',
  );
  need(
    typeof v.rulesetVersion === 'string' && RULESET_ID_PATTERN.test(v.rulesetVersion),
    'rulesetVersion',
  );
  need(v.contentType === 'number', 'contentType');
  need(v.mode === 'classic', 'mode');
  need(v.isDebug === false, 'isDebug');
  need(
    typeof v.seed === 'number' &&
      Number.isSafeInteger(v.seed) &&
      v.seed >= 0 &&
      v.seed <= 0xffffffff,
    'seed',
  );
  for (const k of [
    'finalScore',
    'correctCount',
    'wrongCount',
    'timeoutCount',
    'totalAnswered',
    'maxCombo',
    'highestPassedLevel',
  ] as const)
    need(isNonNegInt(v[k]), k);
  need(
    isNonNegInt(v.reachedLevel) &&
      (v.reachedLevel as number) >= 1 &&
      (v.reachedLevel as number) <= MAX_SANE_LEVEL,
    'reachedLevel',
  );
  need(
    typeof v.accuracy === 'number' &&
      Number.isFinite(v.accuracy) &&
      v.accuracy >= 0 &&
      v.accuracy <= 1,
    'accuracy',
  );
  need(isNonNegFinite(v.gameDurationMs), 'gameDurationMs');
  need(isEpoch(v.startedAt), 'startedAt');
  need(isEpoch(v.completedAt), 'completedAt');
  need(
    isPositiveFiniteOrNull(v.fastestSuccessfulBaseDurationMs),
    'fastestSuccessfulBaseDurationMs',
  );
  need(isPositiveFiniteOrNull(v.actualTravelDurationMs), 'actualTravelDurationMs');
  if (issues.length) return { ok: false, issues };

  const r = v as unknown as GameRecord;
  need(r.totalAnswered === r.correctCount + r.wrongCount, 'totalAnswered ≠ correct + wrong');
  need(r.timeoutCount <= r.wrongCount, 'timeoutCount > wrongCount');
  need(r.maxCombo <= r.correctCount, 'maxCombo > correctCount');
  need(r.highestPassedLevel <= r.reachedLevel, 'highestPassedLevel > reachedLevel');
  need(r.completedAt >= r.startedAt, 'completedAt < startedAt');
  const expected = r.totalAnswered === 0 ? 0 : r.correctCount / r.totalAnswered;
  need(Math.abs(r.accuracy - expected) <= ACCURACY_TOLERANCE, 'accuracy inconsistent');
  need(
    r.correctCount > 0 || r.fastestSuccessfulBaseDurationMs === null,
    'fastest without a success',
  );
  need(r.correctCount > 0 || r.highestPassedLevel === 0, 'passed level without a success');
  return issues.length ? { ok: false, issues } : { ok: true, value: r };
}

export const EMPTY_LIFETIME_STATS: LifetimeStats = Object.freeze({
  totalGames: 0,
  totalCorrect: 0,
  totalWrong: 0,
  totalTimeout: 0,
  totalAnswered: 0,
  totalPlaytimeMs: 0,
  bestScore: 0,
  highestPassedLevel: 0,
  maxCombo: 0,
  fastestSuccessfulBaseDurationMs: null,
  firstCompletedAt: null,
  lastCompletedAt: null,
});

export function validateLifetimeStats(v: unknown): Validation<LifetimeStats> {
  if (!isObject(v)) return { ok: false, issues: ['not an object'] };
  const issues: string[] = [];
  const need = (cond: boolean, issue: string) => {
    if (!cond) issues.push(issue);
  };
  for (const k of [
    'totalGames',
    'totalCorrect',
    'totalWrong',
    'totalTimeout',
    'totalAnswered',
    'bestScore',
    'highestPassedLevel',
    'maxCombo',
  ] as const)
    need(isNonNegInt(v[k]), k);
  need(isNonNegFinite(v.totalPlaytimeMs), 'totalPlaytimeMs');
  need(
    isPositiveFiniteOrNull(v.fastestSuccessfulBaseDurationMs),
    'fastestSuccessfulBaseDurationMs',
  );
  need(isEpochOrNull(v.firstCompletedAt), 'firstCompletedAt');
  need(isEpochOrNull(v.lastCompletedAt), 'lastCompletedAt');
  if (issues.length) return { ok: false, issues };

  const s = v as unknown as LifetimeStats;
  need(s.totalAnswered === s.totalCorrect + s.totalWrong, 'totalAnswered ≠ correct + wrong');
  need(s.totalTimeout <= s.totalWrong, 'totalTimeout > totalWrong');
  need(s.maxCombo <= s.totalCorrect, 'maxCombo > totalCorrect');
  need(s.highestPassedLevel <= MAX_SANE_LEVEL, 'highestPassedLevel');
  need(
    s.totalCorrect > 0 || s.fastestSuccessfulBaseDurationMs === null,
    'fastest without a success',
  );
  const empty = s.totalGames === 0;
  need(
    !empty || (s.totalAnswered === 0 && s.bestScore === 0 && s.totalPlaytimeMs === 0),
    'stats without games',
  );
  need(
    empty === (s.firstCompletedAt === null) && empty === (s.lastCompletedAt === null),
    'timestamps vs totalGames',
  );
  need(
    s.firstCompletedAt === null ||
      s.lastCompletedAt === null ||
      s.firstCompletedAt <= s.lastCompletedAt,
    'first > last',
  );
  return issues.length ? { ok: false, issues } : { ok: true, value: s };
}

export function validateRulesetBest(v: unknown): Validation<RulesetBest> {
  if (!isObject(v)) return { ok: false, issues: ['not an object'] };
  const ok =
    typeof v.rulesetVersion === 'string' &&
    RULESET_ID_PATTERN.test(v.rulesetVersion) &&
    isNonNegInt(v.games) &&
    (v.games as number) >= 1 &&
    isNonNegInt(v.bestScore) &&
    typeof v.bestScoreSessionId === 'string' &&
    v.bestScoreSessionId.length > 0 &&
    isEpoch(v.bestScoreAt) &&
    isNonNegInt(v.highestPassedLevel) &&
    isNonNegInt(v.maxCombo) &&
    isPositiveFiniteOrNull(v.fastestSuccessfulBaseDurationMs);
  return ok
    ? { ok: true, value: v as unknown as RulesetBest }
    : { ok: false, issues: ['ruleset best'] };
}

const minNullable = (a: number | null, b: number | null) =>
  a === null ? b : b === null ? a : Math.min(a, b);

/** Adds one (validated, non-duplicate) record to the lifetime totals. Monotonic for best values. */
export function addToLifetime(s: LifetimeStats, r: GameRecord): LifetimeStats {
  return {
    totalGames: s.totalGames + 1,
    totalCorrect: s.totalCorrect + r.correctCount,
    totalWrong: s.totalWrong + r.wrongCount,
    totalTimeout: s.totalTimeout + r.timeoutCount,
    totalAnswered: s.totalAnswered + r.totalAnswered,
    totalPlaytimeMs: s.totalPlaytimeMs + r.gameDurationMs,
    bestScore: Math.max(s.bestScore, r.finalScore),
    highestPassedLevel: Math.max(s.highestPassedLevel, r.highestPassedLevel),
    maxCombo: Math.max(s.maxCombo, r.maxCombo),
    fastestSuccessfulBaseDurationMs: minNullable(
      s.fastestSuccessfulBaseDurationMs,
      r.fastestSuccessfulBaseDurationMs,
    ),
    firstCompletedAt:
      s.firstCompletedAt === null ? r.completedAt : Math.min(s.firstCompletedAt, r.completedAt),
    lastCompletedAt:
      s.lastCompletedAt === null ? r.completedAt : Math.max(s.lastCompletedAt, r.completedAt),
  };
}

/** Adds one record to its ruleset's personal-best summary (creates it on first record). */
export function addToRulesetBest(b: RulesetBest | undefined, r: GameRecord): RulesetBest {
  if (!b)
    return {
      rulesetVersion: r.rulesetVersion,
      games: 1,
      bestScore: r.finalScore,
      bestScoreSessionId: r.sessionId,
      bestScoreAt: r.completedAt,
      highestPassedLevel: r.highestPassedLevel,
      maxCombo: r.maxCombo,
      fastestSuccessfulBaseDurationMs: r.fastestSuccessfulBaseDurationMs,
    };
  const better = r.finalScore > b.bestScore;
  return {
    rulesetVersion: b.rulesetVersion,
    games: b.games + 1,
    bestScore: better ? r.finalScore : b.bestScore,
    bestScoreSessionId: better ? r.sessionId : b.bestScoreSessionId,
    bestScoreAt: better ? r.completedAt : b.bestScoreAt,
    highestPassedLevel: Math.max(b.highestPassedLevel, r.highestPassedLevel),
    maxCombo: Math.max(b.maxCombo, r.maxCombo),
    fastestSuccessfulBaseDurationMs: minNullable(
      b.fastestSuccessfulBaseDurationMs,
      r.fastestSuccessfulBaseDurationMs,
    ),
  };
}

/** Rebuilds statistics from a list of records (used only for the V1 → V2 migration). */
export function aggregate(records: readonly GameRecord[]): {
  lifetime: LifetimeStats;
  rulesetBests: Record<string, RulesetBest>;
} {
  let lifetime = EMPTY_LIFETIME_STATS;
  const rulesetBests = createRulesetDictionary();
  const seen = new Set<string>();
  for (const r of records) {
    if (seen.has(r.sessionId)) continue; // never count a session twice
    seen.add(r.sessionId);
    lifetime = addToLifetime(lifetime, r);
    rulesetBests[r.rulesetVersion] = addToRulesetBest(ownEntry(rulesetBests, r.rulesetVersion), r);
  }
  return { lifetime, rulesetBests };
}

/**
 * Ruleset-keyed dictionaries have no prototype, so ids such as "constructor" are plain keys
 * (technical debt TD-02). Use `ownEntry` for lookups.
 */
export function createRulesetDictionary<T = RulesetBest>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

/** Own-property lookup that never returns inherited members. */
export function ownEntry<T>(dict: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : undefined;
}
