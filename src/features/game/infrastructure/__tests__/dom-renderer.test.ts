import { describe, expect, it } from 'vitest';
import { createDomRenderer } from '../renderer/dom-renderer';
import { planMotion } from '../../domain/motion';
import { ManualClock } from '../../testing/manual-clock';
import { fakeMeasure } from '../../testing/test-rig';
import type { MotionSpec } from '../../domain/types';

const spec = (o: Partial<MotionSpec> = {}): MotionSpec => ({
  kind: 'horizontal',
  direction: 'ltr',
  baseDurationMs: 1000,
  yRatio: 0.5,
  ...o,
});

function setup() {
  const clock = new ManualClock();
  const target = document.createElement('div');
  const renderer = createDomRenderer({ target, frames: clock, measure: fakeMeasure });
  const xOf = () => Number(/translate3d\(([-\d.]+)px/.exec(target.style.transform)?.[1]);
  return { clock, target, renderer, xOf };
}

describe('DOM renderer', () => {
  it.each(['ltr', 'rtl'] as const)(
    '%s: starts off-stage, completes only after fully leaving',
    async (direction) => {
      const { clock, target, renderer, xOf } = setup();
      const size = await renderer.prepare('5832');
      const plan = planMotion(spec({ direction }), size);
      const pb = renderer.play(plan);
      clock.frame(16);
      expect(xOf()).toBe(direction === 'ltr' ? -size.width : 1000);
      let completed = false;
      void pb.done.then(() => (completed = true));
      clock.runFrames(16, plan.travelDurationMs - 40);
      await Promise.resolve();
      expect(completed).toBe(false);
      clock.runFrames(16);
      const outcome = await pb.done;
      expect(outcome.status).toBe('completed');
      expect(target.style.visibility).toBe('hidden');
      expect(target.textContent).toBe(''); // answer not left in the DOM
    },
  );

  it('different lengths move at the same speed for the same base duration', async () => {
    const speeds: number[] = [];
    for (const content of ['12', '12345678']) {
      const { clock, renderer, xOf } = setup();
      const plan = planMotion(spec({ baseDurationMs: 720 }), await renderer.prepare(content));
      renderer.play(plan);
      clock.frame(16);
      const x0 = xOf();
      clock.frame(100);
      speeds.push((xOf() - x0) / 100);
    }
    // transform values are rounded to 0.01 px → compare at 1e-4 px/ms
    expect(speeds[0]).toBeCloseTo(speeds[1]!, 4);
    expect(speeds[0]).toBeCloseTo(1000 / 720, 4);
  });

  it.each([[60], [120], [144]])(
    '%iHz: actual travel matches the planned travel time (within one frame)',
    async (hz) => {
      const { clock, renderer } = setup();
      const plan = planMotion(spec({ baseDurationMs: 840 }), await renderer.prepare('4711'));
      const pb = renderer.play(plan);
      clock.runFrames(1000 / hz);
      const o = await pb.done;
      expect(o.status).toBe('completed');
      if (o.status !== 'completed') return;
      expect(o.actualTravelMs).toBeGreaterThanOrEqual(plan.travelDurationMs - 1e-6);
      expect(o.actualTravelMs - plan.travelDurationMs).toBeLessThan(1000 / hz + 1e-6);
      expect(o.diagnostics.meanFrameGapMs).toBeCloseTo(1000 / hz, 5);
    },
  );

  it('a long frame stall does not slow the target down (position comes from elapsed time)', async () => {
    const { clock, renderer, xOf } = setup();
    const plan = planMotion(spec({ baseDurationMs: 1000 }), await renderer.prepare('58'));
    const pb = renderer.play(plan);
    clock.frame(16);
    const x0 = xOf();
    clock.frame(300); // dropped frames
    expect(xOf() - x0).toBeCloseTo(300, 6);
    clock.runFrames(16);
    const o = await pb.done;
    expect(o.status === 'completed' && o.diagnostics.maxFrameGapMs).toBe(300);
  });

  it('cancel stops frames, hides and clears the target', async () => {
    const { clock, target, renderer } = setup();
    const pb = renderer.play(planMotion(spec(), await renderer.prepare('99')));
    clock.frame(16);
    pb.cancel();
    expect((await pb.done).status).toBe('cancelled');
    expect(clock.pendingFrames).toBe(0);
    expect(target.textContent).toBe('');
  });

  it('dispose cancels an active playback and rejects later use', async () => {
    const { clock, renderer } = setup();
    const pb = renderer.play(planMotion(spec(), await renderer.prepare('12')));
    renderer.dispose();
    expect((await pb.done).status).toBe('cancelled');
    expect(clock.pendingFrames).toBe(0);
    await expect(renderer.prepare('12')).rejects.toThrow();
    expect((await renderer.play(planMotion(spec(), { width: 10, height: 10 })).done).status).toBe(
      'error',
    );
  });

  it('reports an error when the target cannot be measured', async () => {
    const renderer = createDomRenderer({
      target: document.createElement('div'),
      frames: new ManualClock(),
    });
    await expect(renderer.prepare('12')).rejects.toThrow(/measurable/);
  });

  it('keeps the vertical position inside the safe band for random heights', async () => {
    const { clock, renderer } = setup();
    const size = await renderer.prepare('123456');
    for (const yRatio of [0, 0.3, 1]) {
      const plan = planMotion(spec({ yRatio }), size);
      expect(plan.y).toBeGreaterThanOrEqual(40);
      expect(plan.y + size.height).toBeLessThanOrEqual(560);
      renderer.play(plan).cancel();
      clock.frame(16);
    }
  });
});
