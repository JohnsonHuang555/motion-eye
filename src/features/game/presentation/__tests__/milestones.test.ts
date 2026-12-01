import { describe, expect, it } from 'vitest';
import { answer } from '@/testing/fixtures';
import { comboMultiplier, pointsFor } from '../../domain/scoring';
import { INITIAL_MILESTONES, speedMilestoneFor, trackMilestones } from '../milestones';

describe('visual milestones (no rule effect)', () => {
  it('combo milestones at 5, 10, 20, 30 only', () => {
    for (const [combo, hit] of [
      [4, null],
      [5, 5],
      [6, null],
      [10, 10],
      [20, 20],
      [30, 30],
      [31, null],
    ] as const) {
      const r = trackMilestones(
        INITIAL_MILESTONES,
        answer({ questionId: `q${combo}`, comboAfter: combo }),
        0,
        null,
      );
      expect(r.events.comboMilestone).toBe(hit);
    }
  });

  it('never changes scoring: the multiplier is still capped at 1.5 and points are unchanged', () => {
    expect(comboMultiplier(30)).toBe(1.5);
    expect(pointsFor(5, 30)).toBe(750);
  });

  it('speed milestones use base duration and fire once per threshold, fastest first', () => {
    expect(speedMilestoneFor(1001)).toBeNull();
    expect(speedMilestoneFor(1000)).toBe(1000);
    expect(speedMilestoneFor(800)).toBe(800);
    expect(speedMilestoneFor(480)).toBe(600);
    let s = INITIAL_MILESTONES;
    const seq = [990, 950, 790, 600, 820];
    const got = seq.map((ms, i) => {
      const r = trackMilestones(s, answer({ questionId: `q${i}`, baseDurationMs: ms }), 0, null);
      s = r.state;
      return r.events.speedMilestone;
    });
    expect(got).toEqual([1000, null, 800, 600, null]);
  });

  it('new personal best shows once, only when a stored best exists and is exceeded', () => {
    let s = INITIAL_MILESTONES;
    const step = (id: string, score: number, prev: number | null) => {
      const r = trackMilestones(s, answer({ questionId: id }), score, prev);
      s = r.state;
      return r.events.newPersonalBest;
    };
    expect(step('a', 100, 150)).toBe(false);
    expect(step('b', 200, 150)).toBe(true);
    expect(step('c', 300, 150)).toBe(false); // at most one main notice per run
    s = INITIAL_MILESTONES;
    expect(step('d', 500, null)).toBe(false); // no stored record → no in-game chip
  });

  it('is idempotent per question and ignores wrong / time-out answers', () => {
    const a = answer({ questionId: 'x', comboAfter: 5 });
    const first = trackMilestones(INITIAL_MILESTONES, a, 10, 0);
    const again = trackMilestones(first.state, a, 10, 0);
    expect(again.state).toBe(first.state);
    expect(again.events).toBe(first.events);
    const wrong = trackMilestones(
      INITIAL_MILESTONES,
      answer({ questionId: 'w', outcome: 'wrong', comboAfter: 0 }),
      999,
      0,
    );
    expect(wrong.events).toEqual({
      comboMilestone: null,
      speedMilestone: null,
      newPersonalBest: false,
    });
  });
});
