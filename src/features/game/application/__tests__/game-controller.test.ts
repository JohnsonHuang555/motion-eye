import { describe, expect, it } from 'vitest';
import { createRig } from '../../testing/test-rig';
import {
  CHOICE_ANSWER_MS,
  COUNTDOWN_STEP_MS,
  FEEDBACK_MS,
  MODE_SWITCH_NOTICE_MS,
} from '../../domain/difficulty';
import { STORAGE_KEY } from '../../infrastructure/storage/local-storage-repository';
import type { createRig as CreateRig } from '../../testing/test-rig';

type Rig = ReturnType<typeof CreateRig>;

async function answerCurrent(rig: Rig, correct: boolean) {
  await rig.toAnswering();
  const s = rig.snap();
  const q = s.question!;
  const seen = rig.seen();
  if (q.answerMode === 'choice') {
    const value = correct ? seen : q.options!.find((o) => o !== seen)!;
    rig.controller.submitChoice(value);
  } else {
    const value = correct ? seen : (seen[0] === '9' ? '0' : '9') + seen.slice(1);
    for (const d of value) rig.controller.inputKey({ kind: 'digit', digit: d });
    rig.controller.submitInput();
  }
  expect(rig.snap().phase).toBe('FEEDBACK');
  return rig.snap().feedback!;
}

describe('GameController — flow', () => {
  it('countdown 3·2·1 at 1000 ms each, then READY → PLAYING → ANSWERING only after the target exits', async () => {
    const rig = createRig();
    rig.start();
    expect(rig.snap()).toMatchObject({ phase: 'COUNTDOWN', countdown: 3 });
    rig.clock.advance(COUNTDOWN_STEP_MS - 1);
    expect(rig.snap().countdown).toBe(3);
    rig.clock.advance(1);
    expect(rig.snap().countdown).toBe(2);
    rig.clock.advance(COUNTDOWN_STEP_MS * 2);
    expect(rig.snap().phase).toBe('READY');
    await rig.untilAsync((s) => s.phase === 'PLAYING');
    // While the target is moving, answers are refused.
    rig.controller.submitChoice(rig.snap().question?.options?.[0] ?? '');
    expect(rig.snap().phase).toBe('PLAYING');
    expect(rig.snap().stats?.totalAnswered).toBe(0);
    await rig.toAnswering();
    const m = rig.snap().motion!;
    expect(m.actualTravelMs).toBeGreaterThanOrEqual(m.plannedTravelMs - 1e-6);
    expect(rig.snap().answerWindow!.deadline - rig.snap().answerWindow!.openedAt).toBe(
      CHOICE_ANSWER_MS,
    );
    expect(rig.target.textContent).toBe(''); // the answer is no longer in the DOM while answering
  });

  it('correct answer → feedback 800 ms → next question; score and level update', async () => {
    const rig = createRig();
    rig.start();
    const fb = await answerCurrent(rig, true);
    expect(fb).toMatchObject({ outcome: 'correct', pointsAwarded: 100 });
    rig.clock.advance(FEEDBACK_MS - 1);
    expect(rig.snap().phase).toBe('FEEDBACK');
    rig.clock.advance(1);
    expect(rig.snap().phase).toBe('READY');
    expect(rig.snap().question?.index).toBe(1);
  });

  it('three wrong answers: completes, saves exactly once, presents GAME_OVER', async () => {
    const rig = createRig();
    rig.start();
    await answerCurrent(rig, true);
    for (let i = 0; i < 3; i++) {
      rig.clock.advance(FEEDBACK_MS);
      await answerCurrent(rig, false);
    }
    // Saved at final settlement — before the feedback finished.
    expect(rig.snap().phase).toBe('FEEDBACK');
    expect(rig.snap().save).toEqual({ status: 'saved' });
    expect(rig.repository.list().value).toHaveLength(1);
    rig.clock.advance(FEEDBACK_MS);
    expect(rig.snap().phase).toBe('GAME_OVER');
    expect(rig.snap().result).toMatchObject({
      finalScore: 100,
      correctCount: 1,
      wrongCount: 3,
      accuracy: 0.25,
    });
    expect(rig.repository.list().value).toHaveLength(1);
    expect(rig.clock.pendingTimers).toBe(0);
  });

  it('exposes the settled answer log only after completion (nothing during play)', async () => {
    const rig = createRig();
    rig.start({ startLives: 1 });
    await answerCurrent(rig, true);
    expect(rig.snap().answerLog).toBeNull();
    rig.clock.advance(FEEDBACK_MS);
    await answerCurrent(rig, false);
    expect(rig.snap().phase).toBe('FEEDBACK');
    expect(rig.snap().answerLog).toBeNull();
    rig.clock.advance(FEEDBACK_MS);
    const s = rig.snap();
    expect(s.phase).toBe('GAME_OVER');
    expect(s.answerLog?.map((a) => a.outcome)).toEqual(['correct', 'wrong']);
    expect(s.answerLog?.reduce((n, a) => n + a.pointsAwarded, 0)).toBe(s.result?.finalScore);
  });

  it('visibility change during the final feedback keeps the completed result (no loss, no interruption)', async () => {
    const rig = createRig();
    rig.start({ startLives: 1 });
    await answerCurrent(rig, false);
    rig.controller.interrupt('visibility-hidden');
    expect(rig.snap().phase).toBe('GAME_OVER');
    expect(rig.snap().interruption).toBeNull();
    expect(rig.repository.list().value).toHaveLength(1);
    rig.clock.advance(5000);
    expect(rig.repository.list().value).toHaveLength(1);
  });

  it('interruption mid-run: INTERRUPTED, nothing saved, all timers & frames released', async () => {
    const rig = createRig();
    rig.start();
    await rig.untilAsync((s) => s.phase === 'PLAYING');
    rig.controller.interrupt('visibility-hidden');
    await rig.flush();
    expect(rig.snap()).toMatchObject({ phase: 'INTERRUPTED', interruption: 'visibility-hidden' });
    expect(rig.storage.getItem(STORAGE_KEY)).toBeNull();
    expect(rig.clock.pendingTimers).toBe(0);
    expect(rig.clock.pendingFrames).toBe(0);
    rig.clock.advance(20_000);
    expect(rig.snap().phase).toBe('INTERRUPTED');
  });

  it('debug sessions are never saved', async () => {
    const rig = createRig();
    rig.start({ isDebug: true, startLives: 1 });
    await answerCurrent(rig, false);
    expect(rig.snap().save).toEqual({ status: 'skipped-debug' });
    expect(rig.storage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('stale callbacks of an old session never affect a new one', async () => {
    const rig = createRig();
    rig.start();
    await rig.untilAsync((s) => s.phase === 'READY');
    const first = rig.snap().sessionId;
    rig.start(); // restart while the old READY timer and prepare() are pending
    const second = rig.snap().sessionId;
    expect(second).not.toBe(first);
    expect(rig.snap()).toMatchObject({ phase: 'COUNTDOWN', countdown: 3 });
    rig.clock.advance(2500); // old READY delay would have fired here
    await rig.flush();
    expect(rig.snap()).toMatchObject({ sessionId: second, phase: 'COUNTDOWN', countdown: 1 });
    await answerCurrent(rig, true);
    expect(rig.snap().stats).toMatchObject({ correctCount: 1, totalAnswered: 1 });
  });

  it('timer firing early is re-armed: exactly one time-out, at the deadline', async () => {
    const rig = createRig();
    rig.start();
    await rig.toAnswering();
    rig.clock.earlyFireMs = 7;
    const { deadline } = rig.snap().answerWindow!;
    rig.clock.advance(deadline - rig.clock.now() - 1);
    expect(rig.snap().phase).toBe('ANSWERING');
    expect(rig.snap().stats?.lives).toBe(3);
    rig.clock.advance(1);
    expect(rig.snap().phase).toBe('FEEDBACK');
    expect(rig.snap().feedback?.outcome).toBe('timeout');
    expect(rig.snap().stats).toMatchObject({ lives: 2, timeoutCount: 1, totalAnswered: 1 });
  });

  it('submit and deadline at the same instant settle once (time-out wins at now ≥ deadline)', async () => {
    const rig = createRig();
    rig.start();
    await rig.toAnswering();
    const seen = rig.seen();
    const { deadline } = rig.snap().answerWindow!;
    rig.clock.jump(deadline - rig.clock.now()); // time reaches the deadline, timer not yet run
    rig.controller.submitChoice(seen);
    rig.clock.advance(0); // timer runs now
    rig.clock.advance(1);
    expect(rig.snap().feedback?.outcome).toBe('timeout');
    expect(rig.snap().stats).toMatchObject({
      lives: 2,
      score: 0,
      totalAnswered: 1,
      timeoutCount: 1,
    });
    rig.clock.advance(FEEDBACK_MS);
    expect(rig.snap().question?.index).toBe(1); // next question triggered exactly once
  });

  it('input mode: incomplete input cannot be submitted; leading zeros are kept', async () => {
    const rig = createRig();
    rig.start({ isDebug: true, startLevel: 8, forcedContents: ['0281'] });
    await rig.toAnswering();
    expect(rig.snap().question).toMatchObject({ answerMode: 'input', digits: 4 });
    for (const d of '028') rig.controller.inputKey({ kind: 'digit', digit: d });
    expect(rig.snap()).toMatchObject({ input: '028', canSubmitInput: false });
    rig.controller.submitInput();
    expect(rig.snap().phase).toBe('ANSWERING');
    rig.controller.inputKey({ kind: 'digit', digit: 'x' });
    rig.controller.inputKey({ kind: 'digit', digit: '1' });
    rig.controller.inputKey({ kind: 'digit', digit: '7' }); // beyond the length → ignored
    expect(rig.snap()).toMatchObject({ input: '0281', canSubmitInput: true });
    rig.controller.submitInput();
    expect(rig.snap().feedback).toMatchObject({
      outcome: 'correct',
      submitted: '0281',
      expected: '0281',
    });
  });

  it('Lv.6 → Lv.7 shows a fixed-length notice before the first input question (answer clock not running)', async () => {
    const rig = createRig();
    rig.start({ isDebug: true, startLevel: 6 });
    await answerCurrent(rig, true);
    rig.clock.advance(FEEDBACK_MS);
    await answerCurrent(rig, true);
    rig.clock.advance(FEEDBACK_MS);
    expect(rig.snap()).toMatchObject({
      phase: 'READY',
      modeSwitchNotice: true,
      answerWindow: null,
    });
    expect(rig.snap().question?.answerMode).toBe('input');
    rig.clock.advance(MODE_SWITCH_NOTICE_MS);
    await rig.flush();
    expect(rig.snap().phase).toBe('READY');
  });

  it('only effective stage changes interrupt (address bar height changes do not)', async () => {
    const rig = createRig();
    rig.start();
    rig.controller.reportStage({ width: 390, height: 234, orientation: 'portrait' });
    rig.controller.reportStage({ width: 390, height: 260, orientation: 'portrait' });
    expect(rig.snap().phase).toBe('COUNTDOWN');
    rig.controller.reportStage({ width: 844, height: 506, orientation: 'landscape' });
    expect(rig.snap()).toMatchObject({ phase: 'INTERRUPTED', interruption: 'orientation-change' });
  });

  it('snapshots are not published per animation frame', async () => {
    const rig = createRig();
    rig.start();
    await rig.untilAsync((s) => s.phase === 'PLAYING');
    const before = rig.snapshots.length;
    await rig.toAnswering();
    expect(rig.snapshots.length - before).toBeLessThanOrEqual(2);
  });

  it('a renderer failure interrupts the run', async () => {
    const rig = createRig();
    rig.renderer.prepare = () => Promise.reject(new Error('boom'));
    rig.start();
    rig.clock.advance(3 * COUNTDOWN_STEP_MS + 1600);
    await rig.flush();
    expect(rig.snap()).toMatchObject({ phase: 'INTERRUPTED', interruption: 'renderer-error' });
  });

  it('dispose releases every timer and frame', async () => {
    const rig = createRig();
    rig.start();
    await rig.untilAsync((s) => s.phase === 'PLAYING');
    rig.controller.dispose();
    await rig.flush();
    expect(rig.clock.pendingTimers).toBe(0);
    expect(rig.clock.pendingFrames).toBe(0);
  });

  it('debug helpers refuse to work in normal sessions', async () => {
    const rig = createRig();
    rig.start();
    await rig.toAnswering();
    expect(rig.controller.debugContent()).toBeNull();
    expect(rig.controller.debugSettle('correct')).toBe(false);
    expect(rig.snap().phase).toBe('ANSWERING');
  });
});

describe('GameController — stage observation lifecycle (P1-03)', () => {
  const portrait = (width: number, height = (width * 3) / 5) => ({
    width,
    height,
    orientation: 'portrait' as const,
  });
  const interrupted = (reason = 'stage-resized') => ({
    phase: 'INTERRUPTED',
    interruption: reason,
  });

  // Regression: start() used to drop the observation made before the session, so the first real
  // resize only became the new baseline.
  it('stage observed before the session → the first effective resize interrupts', () => {
    const rig = createRig();
    rig.controller.reportStage(portrait(390));
    rig.start();
    rig.controller.reportStage(portrait(300));
    expect(rig.snap()).toMatchObject(interrupted());
  });

  it('session started before any observation → the first observation is the baseline', () => {
    const rig = createRig();
    rig.start();
    rig.controller.reportStage(portrait(390));
    expect(rig.snap().phase).toBe('COUNTDOWN');
    rig.controller.reportStage(portrait(300));
    expect(rig.snap()).toMatchObject(interrupted());
  });

  // Regression: comparing with the previous observation let small steps add up unnoticed.
  it('many small resizes that add up to an effective change interrupt', () => {
    const rig = createRig();
    rig.controller.reportStage(portrait(400));
    rig.start();
    rig.controller.reportStage(portrait(390));
    rig.controller.reportStage(portrait(380));
    expect(rig.snap().phase).toBe('COUNTDOWN'); // 20 px ≤ tolerance
    rig.controller.reportStage(portrait(370)); // 30 px from the baseline
    expect(rig.snap()).toMatchObject(interrupted());
  });

  it('unchanged stage, jitter and address-bar height changes never interrupt', () => {
    const rig = createRig();
    rig.controller.reportStage(portrait(390));
    rig.start();
    for (const o of [
      portrait(390),
      portrait(392),
      portrait(388),
      portrait(390, 260),
      portrait(395, 200),
    ])
      rig.controller.reportStage(o);
    expect(rig.snap().phase).toBe('COUNTDOWN');
  });

  it('orientation change interrupts', () => {
    const rig = createRig();
    rig.controller.reportStage(portrait(390));
    rig.start();
    rig.controller.reportStage({ width: 390, height: 234, orientation: 'landscape' });
    expect(rig.snap()).toMatchObject(interrupted('orientation-change'));
  });

  it('retry keeps a valid baseline: the first effective resize of the new run interrupts', async () => {
    const rig = createRig();
    rig.controller.reportStage(portrait(390));
    rig.start({ startLives: 1 });
    await answerCurrent(rig, false);
    rig.clock.advance(FEEDBACK_MS);
    expect(rig.snap().phase).toBe('GAME_OVER');
    rig.start(); // retry — no new ResizeObserver callback
    rig.controller.reportStage(portrait(390));
    expect(rig.snap().phase).toBe('COUNTDOWN');
    rig.controller.reportStage(portrait(300));
    expect(rig.snap()).toMatchObject(interrupted());
    rig.start(); // retry after an interruption: baseline is the latest size (300)
    rig.controller.reportStage(portrait(300));
    expect(rig.snap().phase).toBe('COUNTDOWN');
    rig.controller.reportStage(portrait(390));
    expect(rig.snap()).toMatchObject(interrupted());
  });

  it('a detached stage’s last size is not reused as the next baseline', () => {
    const rig = createRig();
    rig.controller.reportStage(portrait(390));
    rig.controller.stageDetached();
    rig.start();
    rig.controller.reportStage(portrait(600)); // new stage mount: becomes the baseline
    expect(rig.snap().phase).toBe('COUNTDOWN');
    rig.controller.reportStage(portrait(500));
    expect(rig.snap()).toMatchObject(interrupted());
  });

  it('resize after the final answer keeps the completed, saved result', async () => {
    const rig = createRig();
    rig.controller.reportStage(portrait(390));
    rig.start({ startLives: 1 });
    await answerCurrent(rig, false);
    rig.controller.reportStage(portrait(844));
    rig.controller.reportStage({ width: 844, height: 506, orientation: 'landscape' });
    expect(rig.snap()).toMatchObject({
      phase: 'GAME_OVER',
      interruption: null,
      save: { status: 'saved' },
    });
    expect(rig.repository.lifetimeStats().value.totalGames).toBe(1);
  });

  it('interrupted and debug runs never change lifetime statistics', async () => {
    const rig = createRig();
    rig.controller.reportStage(portrait(390));
    rig.start();
    await rig.untilAsync((s) => s.phase === 'PLAYING');
    rig.controller.reportStage(portrait(300));
    expect(rig.snap().phase).toBe('INTERRUPTED');
    rig.start({ isDebug: true, startLives: 1 });
    await answerCurrent(rig, false);
    expect(rig.repository.lifetimeStats().value.totalGames).toBe(0);
    expect(rig.repository.list().value).toHaveLength(0);
  });

  it('after dispose (route change) no stale observation or baseline survives', () => {
    const rig = createRig();
    rig.controller.reportStage(portrait(390));
    rig.start();
    rig.controller.dispose('route-change');
    rig.start();
    rig.controller.reportStage(portrait(700)); // fresh baseline
    expect(rig.snap().phase).toBe('COUNTDOWN');
  });
});
