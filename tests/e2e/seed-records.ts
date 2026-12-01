/**
 * Test-only seed data: a valid Schema V2 payload written into an isolated browser context of an E2E
 * or screenshot run (never into a real player's storage).
 */
/** A valid Schema V2 payload for this test context (two rulesets). */
export function seedPayload(n = 12, scale = 1) {
  const records = Array.from({ length: n }, (_, k) => {
    const i = n - k; // newest first
    const ruleset = i % 4 === 0 ? 'gbs-0.0' : 'gbs-0.1';
    const correct = 2 + (i % 5);
    const wrong = 3;
    return {
      sessionId: `seed-${i}`,
      rulesetVersion: ruleset,
      contentType: 'number',
      mode: 'classic',
      seed: i,
      isDebug: false,
      finalScore: 100 * i * scale,
      correctCount: correct,
      wrongCount: wrong,
      timeoutCount: 1,
      totalAnswered: correct + wrong,
      accuracy: correct / (correct + wrong),
      highestPassedLevel: 1 + (i % 4),
      reachedLevel: 2 + (i % 4),
      maxCombo: 2,
      fastestSuccessfulBaseDurationMs: 1530,
      actualTravelDurationMs: 1800,
      gameDurationMs: 60_000,
      startedAt: Date.UTC(2026, 10, i, 10),
      completedAt: Date.UTC(2026, 10, i, 10, 1),
    };
  });
  const sum = (f: (r: (typeof records)[number]) => number) => records.reduce((a, r) => a + f(r), 0);
  const bests: Record<string, unknown> = {};
  for (const rs of ['gbs-0.1', 'gbs-0.0']) {
    const of = records.filter((r) => r.rulesetVersion === rs);
    const top = of.reduce((a, b) => (b.finalScore > a.finalScore ? b : a));
    bests[rs] = {
      rulesetVersion: rs,
      games: of.length,
      bestScore: top.finalScore,
      bestScoreSessionId: top.sessionId,
      bestScoreAt: top.completedAt,
      highestPassedLevel: Math.max(...of.map((r) => r.highestPassedLevel)),
      maxCombo: 2,
      fastestSuccessfulBaseDurationMs: 1530,
    };
  }
  return {
    version: 2,
    meta: { appVersion: 'e2e', updatedAt: 1 },
    records,
    lifetimeStats: {
      totalGames: n,
      totalCorrect: sum((r) => r.correctCount),
      totalWrong: sum((r) => r.wrongCount),
      totalTimeout: sum((r) => r.timeoutCount),
      totalAnswered: sum((r) => r.totalAnswered),
      totalPlaytimeMs: sum((r) => r.gameDurationMs),
      bestScore: Math.max(...records.map((r) => r.finalScore)),
      highestPassedLevel: Math.max(...records.map((r) => r.highestPassedLevel)),
      maxCombo: 2,
      fastestSuccessfulBaseDurationMs: 1530,
      firstCompletedAt: Math.min(...records.map((r) => r.completedAt)),
      lastCompletedAt: Math.max(...records.map((r) => r.completedAt)),
    },
    rulesetBests: bests,
    recentSessionIds: records.map((r) => r.sessionId),
    quarantine: [],
  };
}
