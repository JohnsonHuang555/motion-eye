// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { planMotion, sampleMotion, targetTop, travelDurationMs, velocityFor } from '../motion';
import { STAGE_HEIGHT, STAGE_VERTICAL_MARGIN, STAGE_WIDTH } from '../difficulty';
import type { MotionSpec } from '../types';

const spec = (o: Partial<MotionSpec> = {}): MotionSpec => ({
  kind: 'horizontal',
  direction: 'ltr',
  baseDurationMs: 1000,
  yRatio: 0.5,
  ...o,
});

describe('motion math', () => {
  it('velocity = stageWidth / baseDuration, independent of content width', () => {
    const narrow = planMotion(spec(), { width: 120, height: 110 });
    const wide = planMotion(spec(), { width: 600, height: 110 });
    expect(narrow.velocity).toBe(wide.velocity);
    expect(narrow.velocity).toBe(STAGE_WIDTH / 1000);
  });

  it('travel duration = (stageWidth + targetWidth) / velocity', () => {
    expect(travelDurationMs(1000, 200)).toBe(1200);
    expect(
      planMotion(spec({ baseDurationMs: 480 }), { width: 500, height: 100 }).travelDurationMs,
    ).toBeCloseTo(720, 9);
    expect(() => velocityFor(0)).toThrow(RangeError);
  });

  it('starts fully off-stage and finishes fully off-stage (LTR and RTL)', () => {
    const w = 240;
    const ltr = planMotion(spec(), { width: w, height: 100 });
    expect(ltr.startX).toBe(-w);
    expect(sampleMotion(ltr, ltr.travelDurationMs)).toMatchObject({ x: STAGE_WIDTH, done: true });
    const rtl = planMotion(spec({ direction: 'rtl' }), { width: w, height: 100 });
    expect(rtl.startX).toBe(STAGE_WIDTH);
    expect(sampleMotion(rtl, rtl.travelDurationMs)).toMatchObject({ x: -w, done: true });
    expect(sampleMotion(ltr, ltr.travelDurationMs - 1).done).toBe(false);
  });

  it.each([[60], [120], [144]])(
    '%iHz frame sequences produce the same positions as continuous time',
    (hz) => {
      const plan = planMotion(spec({ baseDurationMs: 720 }), { width: 300, height: 100 });
      const dt = 1000 / hz;
      for (let t = 0; t <= plan.travelDurationMs; t += dt) {
        const exact = plan.startX + Math.min(plan.distance, t * plan.velocity);
        expect(sampleMotion(plan, t).x).toBeCloseTo(exact, 9);
      }
    },
  );

  it('irregular / dropped frames do not change speed (position depends only on elapsed time)', () => {
    const plan = planMotion(spec({ baseDurationMs: 840 }), { width: 260, height: 100 });
    const irregular = [0, 16.7, 50, 51, 200, 201.3, 700, plan.travelDurationMs + 400];
    const xs = irregular.map((t) => sampleMotion(plan, t).x);
    irregular.forEach((t, i) =>
      expect(xs[i]).toBeCloseTo(plan.startX + Math.min(plan.distance, t * plan.velocity), 9),
    );
    expect(sampleMotion(plan, plan.travelDurationMs + 400).done).toBe(true);
  });

  it('random heights never clip the target', () => {
    for (const h of [60, 110, 160]) {
      for (let r = 0; r <= 1; r += 0.05) {
        const y = targetTop(r, h);
        expect(y).toBeGreaterThanOrEqual(STAGE_VERTICAL_MARGIN - 1e-9);
        expect(y + h).toBeLessThanOrEqual(STAGE_HEIGHT - STAGE_VERTICAL_MARGIN + 1e-9);
      }
    }
    // Out-of-range ratios are clamped
    expect(targetTop(-1, 100)).toBe(STAGE_VERTICAL_MARGIN);
    expect(targetTop(5, 100)).toBe(STAGE_HEIGHT - STAGE_VERTICAL_MARGIN - 100);
  });
});
