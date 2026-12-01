/**
 * P2-04 / TD-04 (Phase 2B review): the Lv.6 → Lv.7 mode-switch notice is a fixed period of its own,
 * followed by a separate READY fixation period (READY_MIN..READY_MAX), then PLAYING, then the 8 s
 * input window. One engine phase (READY) with a controller-owned sub-stage; no extra RNG draw.
 */
import { describe, expect, it } from 'vitest';
import {
  FEEDBACK_MS,
  INPUT_ANSWER_MS,
  MODE_SWITCH_NOTICE_MS,
  READY_MAX_MS,
  READY_MIN_MS,
} from '../../domain/difficulty';
import { createRig } from '../../testing/test-rig';

type Rig = ReturnType<typeof createRig>;

async function answerCorrect(rig: Rig) {
  await rig.toAnswering();
  rig.controller.submitChoice(rig.seen());
  expect(rig.snap().feedback?.outcome).toBe('correct');
}

/** Lv.6 debug run, two correct answers → the READY of the first Lv.7 (input) question. */
async function toNotice(seed = 7) {
  const rig = createRig();
  rig.start({ isDebug: true, startLevel: 6, seed });
  await answerCorrect(rig);
  rig.clock.advance(FEEDBACK_MS);
  await answerCorrect(rig);
  rig.clock.advance(FEEDBACK_MS);
  return rig;
}

describe('mode-switch notice → separate fixation (TD-04)', () => {
  it('Lv.6 → Lv.7 enters READY with the notice stage, input question, no answer clock', async () => {
    const rig = await toNotice();
    expect(rig.snap()).toMatchObject({
      phase: 'READY',
      modeSwitchNotice: true,
      readyStage: 'notice',
      answerWindow: null,
    });
    expect(rig.snap().question).toMatchObject({ answerMode: 'input', level: 7 });
  });

  it('the notice lasts exactly MODE_SWITCH_NOTICE_MS, then a separate fixation stage follows', async () => {
    const rig = await toNotice();
    rig.clock.advance(MODE_SWITCH_NOTICE_MS - 1);
    expect(rig.snap().readyStage).toBe('notice');
    rig.clock.advance(1);
    expect(rig.snap()).toMatchObject({ phase: 'READY', readyStage: 'fixation' });
    // The target is only measured (hidden) — nothing of the answer is visible during fixation.
    expect(rig.target.style.visibility).toBe('hidden');
  });

  it('the fixation period is READY_MIN..READY_MAX on its own, then PLAYING starts', async () => {
    for (const seed of [1, 7, 42, 99, 1234]) {
      const rig = await toNotice(seed);
      rig.clock.advance(MODE_SWITCH_NOTICE_MS);
      const fixationStart = rig.clock.now();
      await rig.untilAsync((s) => s.phase === 'PLAYING', 5000);
      const fixation = rig.clock.now() - fixationStart;
      expect(fixation).toBeGreaterThanOrEqual(READY_MIN_MS);
      expect(fixation).toBeLessThanOrEqual(READY_MAX_MS + 17); // ≤ one frame of polling granularity
      expect(rig.snap().readyStage).toBeNull();
    }
  });

  it('the input deadline is not shortened: 8 s from the moment the target has left', async () => {
    const rig = await toNotice();
    rig.clock.advance(MODE_SWITCH_NOTICE_MS);
    await rig.toAnswering();
    const w = rig.snap().answerWindow!;
    expect(w.deadline - w.openedAt).toBeCloseTo(INPUT_ANSWER_MS, 6);
    expect(w.openedAt).toBe(rig.clock.now());
  });

  it('a hidden tab during the notice interrupts, and the old notice timer does nothing later', async () => {
    const rig = await toNotice();
    rig.clock.advance(1000);
    rig.controller.interrupt('visibility-hidden');
    expect(rig.snap()).toMatchObject({ phase: 'INTERRUPTED', readyStage: null });
    rig.clock.advance(MODE_SWITCH_NOTICE_MS + READY_MAX_MS);
    await rig.flush();
    expect(rig.snap().phase).toBe('INTERRUPTED');
  });

  it('exit during the notice ends the run without starting playback', async () => {
    const rig = await toNotice();
    rig.clock.advance(500);
    rig.controller.exit();
    const phase = rig.snap().phase;
    rig.clock.advance(MODE_SWITCH_NOTICE_MS + READY_MAX_MS);
    await rig.flush();
    expect(rig.snap().phase).toBe(phase);
    expect(rig.snap().phase).not.toBe('PLAYING');
    expect(rig.target.style.visibility).not.toBe('visible');
  });

  it('restart right after an exit during the notice is not affected by the old notice timer', async () => {
    const rig = await toNotice();
    rig.clock.advance(1200);
    rig.controller.exit();
    rig.start({ seed: 3 });
    const sessionId = rig.snap().sessionId;
    expect(rig.snap()).toMatchObject({ phase: 'COUNTDOWN', readyStage: null });
    // When the old notice would have ended, the new run is still in its countdown.
    rig.clock.advance(MODE_SWITCH_NOTICE_MS - 1200);
    expect(rig.snap()).toMatchObject({ sessionId, phase: 'COUNTDOWN', readyStage: null });
    await rig.untilAsync((s) => s.phase === 'READY');
    expect(rig.snap()).toMatchObject({
      sessionId,
      modeSwitchNotice: false,
      readyStage: 'fixation',
    });
  });

  it('ordinary READY (no mode switch) has only the fixation stage', async () => {
    const rig = createRig();
    rig.start();
    await rig.untilAsync((s) => s.phase === 'READY');
    expect(rig.snap()).toMatchObject({ modeSwitchNotice: false, readyStage: 'fixation' });
  });
});
