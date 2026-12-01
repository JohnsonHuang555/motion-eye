import { describe, expect, it } from 'vitest';
import { answer, gameResult } from '@/testing/fixtures';
import { buildResultModel } from '../result-model';

describe('result presentation model', () => {
  const log = [
    answer({ questionId: 'a', pointsAwarded: 100 }),
    answer({ questionId: 'b', outcome: 'wrong', pointsAwarded: 0 }),
    answer({ questionId: 'c', pointsAwarded: 105 }),
    answer({ questionId: 'd', outcome: 'timeout', pointsAwarded: 0 }),
  ];

  it('score curve comes from the real answer log', () => {
    const m = buildResultModel(gameResult({ finalScore: 205 }), log, null, { status: 'saved' });
    expect(m.curve.map((p) => [p.score, p.outcome])).toEqual([
      [0, 'start'],
      [100, 'correct'],
      [100, 'wrong'],
      [205, 'correct'],
      [205, 'timeout'],
    ]);
  });

  it('first saved record / above previous best → new best', () => {
    expect(buildResultModel(gameResult(), [], null, { status: 'saved' }).best).toEqual({
      kind: 'new-best',
      previous: null,
    });
    expect(
      buildResultModel(gameResult({ finalScore: 900 }), [], 800, { status: 'saved' }).best,
    ).toEqual({ kind: 'new-best', previous: 800 });
    expect(
      buildResultModel(gameResult({ finalScore: 900 }), [], 800, { status: 'duplicate' }).best.kind,
    ).toBe('new-best');
  });

  it('never claims a saved best when saving failed or the run was debug', () => {
    expect(
      buildResultModel(gameResult({ finalScore: 900 }), [], 800, {
        status: 'failed',
        error: 'quota-exceeded',
      }).best,
    ).toEqual({
      kind: 'new-best-unsaved',
      previous: 800,
      reason: 'failed',
    });
    expect(
      buildResultModel(gameResult({ finalScore: 900, isDebug: true }), [], 800, {
        status: 'skipped-debug',
      }).best,
    ).toMatchObject({
      kind: 'new-best-unsaved',
      reason: 'debug',
    });
  });

  it('below the best shows the gap (0 when tied)', () => {
    expect(
      buildResultModel(gameResult({ finalScore: 700 }), [], 800, { status: 'saved' }).best,
    ).toEqual({ kind: 'below', previous: 800, gap: 100 });
    expect(
      buildResultModel(gameResult({ finalScore: 800 }), [], 800, { status: 'saved' }).best,
    ).toEqual({ kind: 'below', previous: 800, gap: 0 });
  });

  it('a 0-point valid record is a real best (0 is not "no record")', () => {
    expect(
      buildResultModel(gameResult({ finalScore: 0 }), [], 0, { status: 'saved' }).best,
    ).toEqual({ kind: 'below', previous: 0, gap: 0 });
  });

  it('fastest read is null without a success (shown as "—", never 0 or Infinity)', () => {
    const m = buildResultModel(
      gameResult({ correctCount: 0, fastestSuccessfulBaseDurationMs: null }),
      [],
      null,
      { status: 'saved' },
    );
    expect(m.fastestMs).toBeNull();
    expect(m.fastestSpeedMilestone).toBeNull();
    expect(
      buildResultModel(gameResult({ fastestSuccessfulBaseDurationMs: 700 }), [], null, {
        status: 'saved',
      }).fastestSpeedMilestone,
    ).toBe(800);
  });
});
