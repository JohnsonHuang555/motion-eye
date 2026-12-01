/**
 * Phase 2C — practice lifecycle in the controller: real DOM renderer (jsdom) + manual clock.
 * Pause / resume / finish, automatic pause, untimed answers, stale callbacks, restart, and
 * isolation (practice never touches the Classic repository).
 */
import { describe, expect, it, vi } from 'vitest';
import { COUNTDOWN_STEP_MS, FEEDBACK_MS } from '../../domain/difficulty';
import { DEFAULT_PRACTICE_CONFIG, validatePracticeConfig } from '../../domain/practice';
import type { PracticeSummary } from '../../domain/practice-summary';
import type { PracticeConfig } from '../../domain/practice';
import { STORAGE_KEY } from '../../infrastructure/storage/local-storage-repository';
import { createRig, MemoryStorage } from '../../testing/test-rig';

const cfg = (o: Partial<PracticeConfig> = {}) =>
  validatePracticeConfig({ ...DEFAULT_PRACTICE_CONFIG, roundLimit: null, ...o });

function rigWithSink() {
  const saved: PracticeSummary[] = [];
  const storage = new MemoryStorage();
  const rig = createRig({
    storage,
    practiceRepository: {
      save: (s) => {
        saved.push(s);
        return { status: 'saved' };
      },
    },
  });
  return { rig, saved, storage };
}

type Rig = ReturnType<typeof createRig>;

async function answer(rig: Rig, correct: boolean) {
  await rig.toAnswering();
  const q = rig.snap().question!;
  const seen = rig.seen();
  if (q.answerMode === 'choice')
    rig.controller.submitChoice(correct ? seen : q.options!.find((o) => o !== seen)!);
  else {
    const v = correct ? seen : (seen[0] === '9' ? '0' : '9') + seen.slice(1);
    for (const d of v) rig.controller.inputKey({ kind: 'digit', digit: d });
    rig.controller.submitInput();
  }
  expect(rig.snap().phase).toBe('FEEDBACK');
  rig.clock.advance(FEEDBACK_MS);
}

describe('Practice in the controller', () => {
  it('runs with the practice mode and a fixed difficulty; no lives lost, no score', async () => {
    const { rig } = rigWithSink();
    rig.start({ practice: cfg({ digits: 4, baseDurationMs: 900 }) });
    expect(rig.snap()).toMatchObject({ mode: 'practice', isDebug: false });
    for (let i = 0; i < 5; i++) await answer(rig, false);
    expect(rig.snap().stats).toMatchObject({ lives: 3, score: 0, level: 1, wrongCount: 5 });
    expect(rig.snap().phase).toBe('READY');
    expect(rig.snap().question).toMatchObject({ digits: 4, baseDurationMs: 900 });
  });

  it('a fixed round limit ends with a practice result; only the practice sink is written', async () => {
    const { rig, saved, storage } = rigWithSink();
    rig.start({ practice: cfg({ roundLimit: 10 }) });
    for (let i = 0; i < 10; i++) await answer(rig, i % 2 === 0);
    expect(rig.snap().phase).toBe('GAME_OVER');
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ rounds: 10, correct: 5, wrong: 5, endedBy: 'limit' });
    expect(rig.snap().practice?.summary).toEqual(saved[0]);
    expect(storage.getItem(STORAGE_KEY)).toBeNull(); // Classic records untouched
    expect(rig.repository.list().value).toEqual([]);
  });

  it('unlimited: the player ends the session; an unsettled question is voided', async () => {
    const { rig, saved } = rigWithSink();
    rig.start({ practice: cfg() });
    await answer(rig, true);
    await answer(rig, true);
    await rig.toAnswering(); // a third question is open…
    rig.controller.finishPractice(); // …and voided
    expect(rig.snap().phase).toBe('GAME_OVER');
    expect(saved[0]).toMatchObject({ rounds: 2, correct: 2, endedBy: 'player' });
    rig.clock.advance(60_000);
    expect(rig.snap().phase).toBe('GAME_OVER');
  });

  it('pause voids the open question, clears the target, cancels timers; resume asks a NEW one', async () => {
    const { rig } = rigWithSink();
    rig.start({ practice: cfg() });
    await answer(rig, true);
    await rig.untilAsync((s) => s.phase === 'PLAYING');
    const voided = rig.snap().question!.id;
    rig.controller.pause('user');
    expect(rig.snap()).toMatchObject({ phase: 'PAUSED', practice: { pauseReason: 'user' } });
    expect(rig.target.textContent).toBe(''); // nothing left to look at
    expect(rig.target.style.visibility).not.toBe('visible');
    rig.clock.advance(30_000);
    await rig.flush();
    expect(rig.snap().phase).toBe('PAUSED'); // no timer fired, no late playback
    expect(rig.snap().stats).toMatchObject({ totalAnswered: 1, wrongCount: 0, timeoutCount: 0 });
    rig.controller.resume();
    expect(rig.snap()).toMatchObject({ phase: 'COUNTDOWN', countdown: 3 });
    rig.clock.advance(COUNTDOWN_STEP_MS * 3);
    await rig.flush();
    expect(rig.snap().phase).toBe('READY');
    expect(rig.snap().question!.id).not.toBe(voided);
    await answer(rig, true);
    expect(rig.snap().stats).toMatchObject({ totalAnswered: 2, correctCount: 2 });
  });

  it('pausing in the answer window: the deadline timer never fires a time-out', async () => {
    const { rig } = rigWithSink();
    rig.start({ practice: cfg({ timer: 'custom', customAnswerSeconds: 2 }) });
    await rig.toAnswering();
    rig.controller.pause('user');
    rig.clock.advance(10_000);
    expect(rig.snap().stats).toMatchObject({ timeoutCount: 0, totalAnswered: 0 });
  });

  it('a hidden tab and an effective stage change pause (they do not interrupt) practice', async () => {
    const { rig } = rigWithSink();
    rig.controller.reportStage({ width: 900, height: 540, orientation: 'landscape' });
    rig.start({ practice: cfg() });
    await rig.toAnswering();
    rig.controller.interrupt('visibility-hidden');
    expect(rig.snap()).toMatchObject({
      phase: 'PAUSED',
      practice: { pauseReason: 'visibility-hidden' },
    });
    rig.controller.resume();
    await rig.toAnswering();
    rig.controller.reportStage({ width: 600, height: 360, orientation: 'landscape' });
    expect(rig.snap()).toMatchObject({
      phase: 'PAUSED',
      practice: { pauseReason: 'stage-resized' },
    });
    rig.controller.resume(); // the new size becomes the baseline
    rig.controller.reportStage({ width: 600, height: 360, orientation: 'landscape' });
    expect(rig.snap().phase).toBe('COUNTDOWN');
    rig.controller.reportStage({ width: 360, height: 216, orientation: 'portrait' });
    expect(rig.snap().practice?.pauseReason).toBe('orientation-change');
  });

  it('Classic keeps its interruption policy (no pause)', async () => {
    const rig = createRig();
    rig.start();
    await rig.toAnswering();
    rig.controller.pause('user');
    expect(rig.snap().phase).toBe('ANSWERING');
    rig.controller.interrupt('visibility-hidden');
    expect(rig.snap()).toMatchObject({ phase: 'INTERRUPTED', interruption: 'visibility-hidden' });
  });

  it('timer off: the answer window stays open indefinitely and no timer is armed', async () => {
    const { rig } = rigWithSink();
    rig.start({ practice: cfg({ timer: 'off' }) });
    await rig.toAnswering();
    expect(rig.snap().answerWindow!.deadline).toBe(Infinity);
    rig.clock.advance(5 * 60_000);
    expect(rig.snap().phase).toBe('ANSWERING');
    rig.controller.submitChoice(rig.seen());
    expect(rig.snap().feedback).toMatchObject({ outcome: 'correct' });
  });

  it('stale callbacks: a playback finishing after pause / restart changes nothing', async () => {
    const { rig } = rigWithSink();
    rig.start({ practice: cfg() });
    await rig.untilAsync((s) => s.phase === 'PLAYING');
    rig.controller.pause('user');
    for (let i = 0; i < 300; i++) rig.clock.frame(16);
    await rig.flush();
    expect(rig.snap().phase).toBe('PAUSED');
    const first = rig.snap().sessionId;
    rig.start({ practice: cfg({ digits: 2 }) }); // restart
    expect(rig.snap().sessionId).not.toBe(first);
    expect(rig.snap()).toMatchObject({ phase: 'COUNTDOWN', stats: { totalAnswered: 0 } });
  });

  it('effective time excludes pauses; zero-round sessions are not stored', async () => {
    const { rig, saved } = rigWithSink();
    rig.start({ practice: cfg() });
    rig.controller.pause('user');
    rig.clock.advance(120_000);
    rig.controller.finishPractice();
    expect(rig.snap().practice?.summary).toMatchObject({
      rounds: 0,
      accuracy: 0,
      averageResponseMs: null,
      pausedMs: 120_000,
    });
    expect(rig.snap().practice!.summary!.effectiveMs).toBeLessThan(1000);
    expect(saved).toEqual([]);
    expect(rig.snap().save).toEqual({ status: 'not-saved' });
  });

  it('the Classic repository refuses a practice-mode result anyway (defence in depth)', () => {
    const { rig } = rigWithSink();
    const spy = vi.spyOn(rig.repository, 'save');
    expect(
      rig.repository.save({
        sessionId: 'x',
        rulesetVersion: 'gbs-0.1',
        contentType: 'number',
        mode: 'practice',
        seed: 1,
        isDebug: false,
        finalScore: 0,
        correctCount: 0,
        wrongCount: 0,
        timeoutCount: 0,
        totalAnswered: 0,
        accuracy: 0,
        highestPassedLevel: 0,
        reachedLevel: 1,
        maxCombo: 0,
        fastestSuccessfulBaseDurationMs: null,
        actualTravelDurationMs: null,
        gameDurationMs: 1,
        startedAt: 1,
        completedAt: 2,
      }),
    ).toEqual({ status: 'failed', error: 'invalid-record' });
    spy.mockRestore();
  });
});
