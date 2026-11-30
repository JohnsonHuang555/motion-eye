import { describe, expect, it } from 'vitest';
import {
  addToLifetime,
  addToRulesetBest,
  aggregate,
  EMPTY_LIFETIME_STATS,
  validateLifetimeStats,
  validateRecord,
} from '../records';
import type { GameRecord } from '../types';

const rec = (o: Partial<GameRecord> = {}): GameRecord => ({
  sessionId: 'a',
  rulesetVersion: 'gbs-0.1',
  contentType: 'number',
  mode: 'classic',
  seed: 7,
  isDebug: false,
  finalScore: 800,
  correctCount: 4,
  wrongCount: 3,
  timeoutCount: 2,
  totalAnswered: 7,
  accuracy: 4 / 7,
  highestPassedLevel: 3,
  reachedLevel: 3,
  maxCombo: 3,
  fastestSuccessfulBaseDurationMs: 1800,
  actualTravelDurationMs: 1810.5,
  gameDurationMs: 30_000.25,
  startedAt: 10,
  completedAt: 30_010.25,
  ...o,
});

describe('record validation (ruleset-agnostic)', () => {
  it('accepts records of any well-formed ruleset id, including unknown future ones', () => {
    for (const v of ['gbs-0.1', 'gbs-0.0', 'gbs-2.3', 'custom_1'])
      expect(validateRecord(rec({ rulesetVersion: v })).ok).toBe(true);
  });

  it('does not apply current GBS numbers (e.g. very high levels or long durations are allowed)', () => {
    expect(
      validateRecord(
        rec({ reachedLevel: 120, highestPassedLevel: 119, fastestSuccessfulBaseDurationMs: 9_000 }),
      ).ok,
    ).toBe(true);
  });

  it('reports the failing invariants', () => {
    const v = validateRecord(rec({ totalAnswered: 99, maxCombo: 50 }));
    expect(v.ok).toBe(false);
    if (!v.ok)
      expect(v.issues).toEqual([
        'totalAnswered ≠ correct + wrong',
        'maxCombo > correctCount',
        'accuracy inconsistent',
      ]);
  });

  it('rejects non-objects', () => {
    expect(validateRecord(null).ok).toBe(false);
    expect(validateRecord('x').ok).toBe(false);
  });
});

describe('lifetime aggregation', () => {
  it('starts empty and valid', () => {
    expect(validateLifetimeStats(EMPTY_LIFETIME_STATS).ok).toBe(true);
  });

  it('adds totals and keeps maxima/minima monotonic', () => {
    let s = addToLifetime(EMPTY_LIFETIME_STATS, rec());
    s = addToLifetime(
      s,
      rec({
        sessionId: 'b',
        finalScore: 100,
        maxCombo: 1,
        highestPassedLevel: 1,
        reachedLevel: 2,
        fastestSuccessfulBaseDurationMs: 2500,
        completedAt: 5,
        startedAt: 1,
        gameDurationMs: 4,
      }),
    );
    expect(s).toMatchObject({
      totalGames: 2,
      bestScore: 800,
      maxCombo: 3,
      highestPassedLevel: 3,
      fastestSuccessfulBaseDurationMs: 1800,
      firstCompletedAt: 5,
      lastCompletedAt: 30_010.25,
    });
    expect(validateLifetimeStats(s).ok).toBe(true);
  });

  it('aggregate never counts the same session twice', () => {
    const { lifetime, rulesetBests } = aggregate([
      rec(),
      rec(),
      rec({ sessionId: 'b', rulesetVersion: 'gbs-0.0' }),
    ]);
    expect(lifetime.totalGames).toBe(2);
    expect(Object.keys(rulesetBests).sort()).toEqual(['gbs-0.0', 'gbs-0.1']);
  });

  it('ruleset best keeps the session that set it', () => {
    let b = addToRulesetBest(undefined, rec());
    b = addToRulesetBest(b, rec({ sessionId: 'b', finalScore: 100 }));
    expect(b).toMatchObject({ games: 2, bestScore: 800, bestScoreSessionId: 'a' });
  });

  it('rejects inconsistent lifetime statistics', () => {
    const s = addToLifetime(EMPTY_LIFETIME_STATS, rec());
    expect(validateLifetimeStats({ ...s, totalAnswered: 1 }).ok).toBe(false);
    expect(validateLifetimeStats({ ...s, maxCombo: 999 }).ok).toBe(false);
    expect(validateLifetimeStats({ ...s, totalGames: 0 }).ok).toBe(false);
    expect(validateLifetimeStats({ ...s, totalPlaytimeMs: -1 }).ok).toBe(false);
  });
});
