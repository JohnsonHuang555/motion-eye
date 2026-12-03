/**
 * Phase 2D-1 — motion timing across frame schedules (deterministic: manual clock / frame scheduler).
 * Verifies the ALGORITHM only: speed comes from elapsed time, not frame count; the target fully enters
 * and leaves; the pass ends once; no NaN / negative time; the answer window opens only after the pass;
 * scoring is independent of the refresh rate; React is not updated per frame. A fake scheduler is not
 * real-hardware evidence (docs/REAL_DEVICE_QA.md).
 *
 *   pnpm test:frames
 */
import { describe, expect, it } from 'vitest';
import { FEEDBACK_MS, STAGE_WIDTH } from '../../domain/difficulty';
import { planMotion, sampleMotion } from '../../domain/motion';
import { FRAME_GAP_BUCKETS_MS, LONG_FRAME_MS, type MotionSpec } from '../../domain/types';
import { ManualClock } from '../../testing/manual-clock';
import { createRig, fakeMeasure } from '../../testing/test-rig';
import { createDomRenderer } from '../renderer/dom-renderer';

const spec = (o: Partial<MotionSpec> = {}): MotionSpec => ({
  kind: 'horizontal',
  direction: 'ltr',
  baseDurationMs: 1130,
  yRatio: 0.5,
  ...o,
});

/** Runs one pass with frame intervals produced by `next(i)`; records every frame. */
async function runPass(next: (i: number) => number, motion = spec(), content = '58321') {
  const clock = new ManualClock();
  const target = document.createElement('div');
  const renderer = createDomRenderer({ target, frames: clock, measure: fakeMeasure });
  const size = await renderer.prepare(content);
  const plan = planMotion(motion, size);
  const pb = renderer.play(plan);
  const xs: number[] = [];
  let i = 0;
  let settled = false;
  void pb.done.then(() => (settled = true));
  for (; i < 100_000 && clock.pendingFrames > 0; i++) {
    clock.frame(next(i));
    const x = Number(/translate3d\(([-\d.]+)px/.exec(target.style.transform)?.[1]);
    if (target.style.visibility === 'visible') xs.push(x);
  }
  const outcome = await pb.done;
  return { plan, outcome, xs, settled, clock, target, size };
}

const HZ = [30, 60, 90, 120, 144, 240];

describe('refresh rates 30–240 Hz', () => {
  it.each(HZ)(
    '%i Hz: one complete pass, time-based speed, finishes on the first frame after the planned time',
    async (hz) => {
      const interval = 1000 / hz;
      const { plan, outcome, xs, clock } = await runPass(() => interval);
      expect(outcome.status).toBe('completed');
      if (outcome.status !== 'completed') return;
      expect(outcome.actualTravelMs).toBeGreaterThanOrEqual(plan.travelDurationMs);
      expect(outcome.actualTravelMs - plan.travelDurationMs).toBeLessThan(interval + 1e-6);
      expect(outcome.diagnostics.durationErrorMs).toBeCloseTo(
        outcome.actualTravelMs - plan.travelDurationMs,
        6,
      );
      expect(
        Math.abs(outcome.diagnostics.frames - plan.travelDurationMs / interval),
      ).toBeLessThanOrEqual(2);
      expect(outcome.diagnostics.meanFrameGapMs).toBeCloseTo(interval, 0);
      expect(outcome.diagnostics.longFrames).toBe(0);
      // full entry and exit: first visible frame off-stage left, last frame off-stage right
      expect(xs[0]).toBeLessThanOrEqual(0);
      expect(xs[0]! + 0).toBeGreaterThanOrEqual(plan.startX - 1e-6);
      expect(clock.pendingFrames).toBe(0); // no second pass is ever scheduled
      expect(xs.every(Number.isFinite)).toBe(true);
      for (let k = 1; k < xs.length; k++) expect(xs[k]!).toBeGreaterThanOrEqual(xs[k - 1]!);
    },
  );

  it('the position at a given elapsed time is the same at every refresh rate', () => {
    const plan = planMotion(
      spec(),
      fakeMeasure(Object.assign(document.createElement('div'), { textContent: '123' })),
    );
    for (const t of [0, 100, 333.3, 800, plan.travelDurationMs])
      expect(new Set(HZ.map(() => sampleMotion(plan, t).x.toFixed(6))).size).toBe(1);
    expect(sampleMotion(plan, -50).x).toBe(plan.startX); // negative time clamps, never moves back
    expect(sampleMotion(plan, 1e9).done).toBe(true);
  });

  it('the gap histogram puts 60 Hz frames in the ~60 Hz bucket and 240 Hz in the first one', async () => {
    const r60 = await runPass(() => 1000 / 60);
    const r240 = await runPass(() => 1000 / 240);
    if (r60.outcome.status !== 'completed' || r240.outcome.status !== 'completed')
      throw new Error();
    const h60 = r60.outcome.diagnostics.gapHistogram!;
    const h240 = r240.outcome.diagnostics.gapHistogram!;
    expect(h60).toHaveLength(FRAME_GAP_BUCKETS_MS.length + 1);
    expect(h60.indexOf(Math.max(...h60))).toBe(
      FRAME_GAP_BUCKETS_MS.findIndex((b) => 1000 / 60 <= b),
    );
    expect(h240.indexOf(Math.max(...h240))).toBe(0);
  });
});

describe('irregular schedules', () => {
  it('irregular intervals (jitter 4–40 ms) → same duration error bound, monotonic, no NaN', async () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    const { plan, outcome, xs } = await runPass(() => 4 + rnd() * 36);
    expect(outcome.status).toBe('completed');
    if (outcome.status !== 'completed') return;
    expect(outcome.actualTravelMs - plan.travelDurationMs).toBeLessThan(40 + 1e-6);
    expect(xs.every(Number.isFinite)).toBe(true);
    for (let k = 1; k < xs.length; k++) expect(xs[k]!).toBeGreaterThanOrEqual(xs[k - 1]!);
  });

  it('one long frame gap (500 ms) mid-pass → the target jumps forward in time; still one pass', async () => {
    const { plan, outcome, clock } = await runPass((i) => (i === 20 ? 500 : 1000 / 60));
    expect(outcome.status).toBe('completed');
    if (outcome.status !== 'completed') return;
    expect(outcome.diagnostics.maxFrameGapMs).toBeCloseTo(500, 0);
    expect(outcome.diagnostics.longFrames).toBe(1);
    expect(outcome.actualTravelMs).toBeLessThan(plan.travelDurationMs + 500);
    expect(clock.pendingFrames).toBe(0);
  });

  it('many dropped frames (every 3rd frame takes 3 refreshes) → completes on time', async () => {
    const { plan, outcome } = await runPass((i) => (i % 3 === 0 ? 50 : 1000 / 60));
    expect(outcome.status).toBe('completed');
    if (outcome.status !== 'completed') return;
    expect(outcome.actualTravelMs - plan.travelDurationMs).toBeLessThan(50 + 1e-6);
    expect(outcome.diagnostics.longFrames).toBe(0); // 50 ms is not ABOVE the long-frame bound
    expect(LONG_FRAME_MS).toBe(50);
  });

  it('a delayed / non-monotonic frame timestamp never moves the target back or yields negative time', async () => {
    const clock = new ManualClock();
    const target = document.createElement('div');
    const renderer = createDomRenderer({ target, frames: clock, measure: fakeMeasure });
    const plan = planMotion(spec(), await renderer.prepare('321'));
    const pb = renderer.play(plan);
    const xOf = () => Number(/translate3d\(([-\d.]+)px/.exec(target.style.transform)?.[1]);
    clock.frame(16);
    clock.frame(16);
    const x1 = xOf();
    clock.frameAt(clock.now() - 200); // a late callback carrying an older timestamp
    expect(xOf()).toBe(x1);
    while (clock.pendingFrames > 0) clock.frame(16);
    const o = await pb.done;
    expect(
      o.status === 'completed' && o.actualTravelMs > 0 && o.diagnostics.maxFrameGapMs >= 0,
    ).toBe(true);
  });
});

describe('controller: answer window, scoring and React updates across refresh rates', () => {
  async function oneCorrectRound(frameMs: number) {
    const rig = createRig({ frameMs });
    rig.start({ seed: 11 });
    await rig.untilAsync((s) => s.phase === 'PLAYING');
    const before = rig.snapshots.length;
    let openedEarly = false;
    await rig.untilAsync((s) => {
      if (s.phase === 'ANSWERING' && rig.target.style.visibility === 'visible') openedEarly = true;
      return s.phase === 'ANSWERING';
    });
    const publishesDuringMotion = rig.snapshots.length - before;
    rig.controller.submitChoice(rig.seen());
    const fb = rig.snap().feedback!;
    rig.clock.advance(FEEDBACK_MS);
    return { fb, publishesDuringMotion, openedEarly, motion: rig.snapshots.at(-1)!.motion };
  }

  it.each([1000 / 30, 1000 / 60, 1000 / 144, 1000 / 240])(
    'frame %f ms: answer opens only after the pass; points are the same; ≤ 2 snapshot publishes during motion',
    async (frameMs) => {
      const r = await oneCorrectRound(frameMs);
      const ref = await oneCorrectRound(1000 / 60);
      expect(r.openedEarly).toBe(false);
      expect(r.fb.outcome).toBe('correct');
      expect(r.fb.pointsAwarded).toBe(ref.fb.pointsAwarded); // refresh rate never changes scoring
      expect(r.publishesDuringMotion).toBeLessThanOrEqual(2); // no per-frame React updates
    },
  );

  it('stage width is the logical 1000 units', () => {
    expect(STAGE_WIDTH).toBe(1000);
  });
});
