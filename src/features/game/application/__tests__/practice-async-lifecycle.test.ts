/**
 * Phase 2C Review P1-03 — practice pause / resume reuses ONE session, so a session check alone cannot
 * tell an old round's late callback from the current one. These tests drive the controller with a
 * fully controllable fake renderer (deferred prepare / playback promises) and a manual clock so every
 * race is deterministic: a callback of an earlier ROUND ATTEMPT must never change the renderer, the
 * playback reference, the snapshot or the error state of the current attempt.
 */
import { describe, expect, it } from 'vitest';
import { GameController } from '../game-controller';
import type { GameSnapshot, PracticeSink, StartOptions } from '../game-controller';
import {
  COUNTDOWN_STEP_MS,
  COUNTDOWN_STEPS,
  FEEDBACK_MS,
  READY_MAX_MS,
} from '../../domain/difficulty';
import { DEFAULT_PRACTICE_CONFIG, validatePracticeConfig } from '../../domain/practice';
import type { PracticeConfig } from '../../domain/practice';
import type { PracticeSummary } from '../../domain/practice-summary';
import type {
  MotionPlan,
  Playback,
  PlaybackOutcome,
  Renderer,
  TargetSize,
} from '../../domain/types';
import {
  createLocalStorageRepository,
  STORAGE_KEY,
} from '../../infrastructure/storage/local-storage-repository';
import { ManualClock } from '../../testing/manual-clock';
import { MemoryStorage } from '../../testing/test-rig';

interface Deferred<T> {
  promise: Promise<T>;
  resolve(v: T): void;
  reject(e: unknown): void;
}
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface FakePlayback {
  plan: MotionPlan;
  done: Deferred<PlaybackOutcome>;
  cancels: number;
}

/** Every prepare / playback is a deferred the test settles explicitly (late, early, or never). */
class FakeRenderer implements Renderer {
  readonly prepares: { content: string; d: Deferred<TargetSize> }[] = [];
  readonly playbacks: FakePlayback[] = [];
  clears = 0;
  disposed = false;
  beginSession(): void {}
  prepare(content: string): Promise<TargetSize> {
    const d = deferred<TargetSize>();
    this.prepares.push({ content, d });
    return d.promise;
  }
  play(plan: MotionPlan): Playback {
    const pb: FakePlayback = { plan, done: deferred<PlaybackOutcome>(), cancels: 0 };
    this.playbacks.push(pb);
    // Cancelling does NOT settle `done` synchronously: the test decides when the old outcome arrives.
    return { done: pb.done.promise, cancel: () => void (pb.cancels += 1) };
  }
  clear(): void {
    this.clears += 1;
  }
  dispose(): void {
    this.disposed = true;
  }
  lastPrepare() {
    return this.prepares[this.prepares.length - 1]!;
  }
  lastPlayback() {
    return this.playbacks[this.playbacks.length - 1]!;
  }
}

const SIZE: TargetSize = { width: 300, height: 120 };
const completed = (ms = 1234): PlaybackOutcome => ({
  status: 'completed',
  actualTravelMs: ms,
  diagnostics: { frames: 60, maxFrameGapMs: 17, meanFrameGapMs: 16.7, font: 'unmanaged' },
});

const cfg = (o: Partial<PracticeConfig> = {}) =>
  validatePracticeConfig({
    ...DEFAULT_PRACTICE_CONFIG,
    roundLimit: null,
    answerMode: 'choice',
    ...o,
  });

function setup() {
  const clock = new ManualClock();
  let renderer = new FakeRenderer();
  const storage = new MemoryStorage();
  const saved: PracticeSummary[] = [];
  const sink: PracticeSink = {
    save: (s) => {
      saved.push(s);
      return { status: 'saved' };
    },
  };
  let ids = 0;
  const controller = new GameController({
    clock,
    repository: createLocalStorageRepository(() => storage),
    practiceRepository: sink,
    getRenderer: () => renderer,
    createSessionId: () => `session-${++ids}`,
    createSeed: () => 4242,
  });
  const snap = (): GameSnapshot => controller.getSnapshot();
  const flush = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };
  const start = (o: StartOptions = {}) => controller.start({ seed: 7, practice: cfg(), ...o });
  /** COUNTDOWN → READY (prepare requested). */
  const toReady = () => clock.advance(COUNTDOWN_STEP_MS * COUNTDOWN_STEPS);
  /** READY → fixation over: waiting for the (deferred) prepare. */
  const toPreparePending = () => {
    toReady();
    clock.advance(READY_MAX_MS);
  };
  /** … → PLAYING (play requested). */
  const toPlaying = async () => {
    toPreparePending();
    renderer.lastPrepare().d.resolve(SIZE);
    await flush();
  };
  /** … → ANSWERING. */
  const toAnswering = async () => {
    await toPlaying();
    renderer.lastPlayback().done.resolve(completed());
    await flush();
  };
  const choose = () => {
    const q = snap().question!;
    controller.submitChoice(q.options![0]!);
  };
  return {
    clock,
    controller,
    storage,
    saved,
    snap,
    flush,
    start,
    toReady,
    toPreparePending,
    toPlaying,
    toAnswering,
    choose,
    get renderer() {
      return renderer;
    },
    swapRenderer() {
      renderer.dispose();
      renderer = new FakeRenderer();
      return renderer;
    },
  };
}

const settled = (s: GameSnapshot) => s.stats!.correctCount + s.stats!.wrongCount;

describe('P1-03 — pause in every phase voids the open round only', () => {
  it('1. prepare pending → pause → the late REJECTION of that prepare does not end the session', async () => {
    const x = setup();
    x.start();
    x.toPreparePending();
    const old = x.renderer.lastPrepare();
    x.controller.pause('user');
    old.d.reject(new Error('font failed after pause'));
    await x.flush();
    expect(x.snap()).toMatchObject({ phase: 'PAUSED', interruption: null });
    x.controller.resume();
    expect(x.snap().phase).toBe('COUNTDOWN');
  });

  it('2. pause during fixation → no playback is ever started for that question', async () => {
    const x = setup();
    x.start();
    x.toReady();
    const old = x.renderer.lastPrepare();
    x.controller.pause('user');
    old.d.resolve(SIZE);
    x.clock.advance(READY_MAX_MS * 2);
    await x.flush();
    expect(x.renderer.playbacks).toHaveLength(0);
    expect(x.snap().phase).toBe('PAUSED');
  });

  it('3. pause during playback → cancelled; a late COMPLETION leaks no motion data', async () => {
    const x = setup();
    x.start();
    await x.toPlaying();
    const old = x.renderer.lastPlayback();
    x.controller.pause('user');
    expect(old.cancels).toBe(1);
    old.done.resolve(completed(9_999));
    await x.flush();
    expect(x.snap().phase).toBe('PAUSED');
    x.controller.resume();
    expect(x.snap().motion?.actualTravelMs ?? null).not.toBe(9_999);
    expect(settled(x.snap())).toBe(0);
  });

  it('4. pause while answering → no wrong / timeout, the deadline never fires', async () => {
    const x = setup();
    x.start({ practice: cfg({ timer: 'custom', customAnswerSeconds: 3 }) });
    await x.toAnswering();
    x.controller.pause('user');
    x.clock.advance(60_000);
    await x.flush();
    expect(x.snap()).toMatchObject({ phase: 'PAUSED' });
    expect(x.snap().stats).toMatchObject({ wrongCount: 0, timeoutCount: 0, correctCount: 0 });
  });

  it('5. pause during feedback → the settled answer stays, the feedback timer never advances', async () => {
    const x = setup();
    x.start();
    await x.toAnswering();
    x.choose();
    expect(x.snap().phase).toBe('FEEDBACK');
    const before = settled(x.snap());
    x.controller.pause('user');
    x.clock.advance(FEEDBACK_MS * 3);
    expect(x.snap().phase).toBe('PAUSED');
    expect(settled(x.snap())).toBe(before);
  });
});

describe('P1-03 — stale callbacks of an earlier attempt', () => {
  it('6/7. pause → resume → a NEW question; the old prepare resolving late starts nothing', async () => {
    const x = setup();
    x.start();
    x.toPreparePending();
    const oldPrepare = x.renderer.lastPrepare();
    const oldId = x.snap().question!.id;
    x.controller.pause('user');
    x.controller.resume();
    x.toReady();
    const newId = x.snap().question!.id;
    expect(newId).not.toBe(oldId);
    oldPrepare.d.resolve(SIZE); // late: belongs to the voided question
    await x.flush();
    expect(x.renderer.playbacks).toHaveLength(0);
    x.clock.advance(READY_MAX_MS);
    x.renderer.lastPrepare().d.resolve(SIZE);
    await x.flush();
    expect(x.renderer.playbacks).toHaveLength(1);
    expect(x.snap()).toMatchObject({ phase: 'PLAYING', question: { id: newId } });
  });

  it('8. the old prepare REJECTING late does not interrupt the new attempt', async () => {
    const x = setup();
    x.start();
    x.toPreparePending();
    const oldPrepare = x.renderer.lastPrepare();
    x.controller.pause('user');
    x.controller.resume();
    x.toPreparePending();
    oldPrepare.d.reject(new Error('stale'));
    await x.flush();
    expect(x.snap()).toMatchObject({ phase: 'READY', interruption: null });
    x.renderer.lastPrepare().d.resolve(SIZE);
    await x.flush();
    expect(x.snap().phase).toBe('PLAYING');
  });

  it('9. the old playback completing late does not clear (or replace) the new playback', async () => {
    const x = setup();
    x.start();
    await x.toPlaying();
    const oldPb = x.renderer.lastPlayback();
    x.controller.pause('user');
    x.controller.resume();
    await x.toPlaying();
    const newPb = x.renderer.lastPlayback();
    expect(newPb).not.toBe(oldPb);
    oldPb.done.resolve({ status: 'cancelled' });
    await x.flush();
    oldPb.done.resolve(completed()); // (already settled — ignored)
    x.controller.pause('user'); // must still cancel the CURRENT playback
    expect(newPb.cancels).toBe(1);
  });

  it('9b. the old playback reporting COMPLETED late does not open the new answer window', async () => {
    const x = setup();
    x.start();
    await x.toPlaying();
    const oldPb = x.renderer.lastPlayback();
    x.controller.pause('user');
    x.controller.resume();
    await x.toPlaying();
    oldPb.done.resolve(completed(5));
    await x.flush();
    expect(x.snap().phase).toBe('PLAYING');
    x.renderer.lastPlayback().done.resolve(completed(700));
    await x.flush();
    expect(x.snap()).toMatchObject({ phase: 'ANSWERING', motion: { actualTravelMs: 700 } });
  });

  it('10. the old playback ERROR does not interrupt the new attempt', async () => {
    const x = setup();
    x.start();
    await x.toPlaying();
    const oldPb = x.renderer.lastPlayback();
    x.controller.pause('user');
    x.controller.resume();
    await x.toPlaying();
    oldPb.done.resolve({ status: 'error', message: 'late frame error' });
    await x.flush();
    expect(x.snap()).toMatchObject({ phase: 'PLAYING', interruption: null });
  });

  it('11. the old answer deadline never settles the new question', async () => {
    const x = setup();
    x.start({ practice: cfg({ timer: 'custom', customAnswerSeconds: 3 }) });
    await x.toAnswering();
    x.controller.pause('user');
    x.controller.resume();
    await x.toAnswering();
    const q = x.snap().question!.id;
    x.clock.advance(2900); // past where the OLD deadline was, before the new one
    expect(x.snap()).toMatchObject({ phase: 'ANSWERING', question: { id: q } });
    expect(x.snap().stats?.timeoutCount).toBe(0);
  });

  it('12. the old feedback timer never skips the new question', async () => {
    const x = setup();
    x.start();
    await x.toAnswering();
    x.choose();
    x.controller.pause('user');
    x.controller.resume();
    x.toReady();
    const q = x.snap().question!.id;
    x.clock.advance(FEEDBACK_MS);
    expect(x.snap()).toMatchObject({ phase: 'READY', question: { id: q } });
  });

  it('13. rapid pause / resume many times → one countdown, one question, one prepare', async () => {
    const x = setup();
    x.start();
    await x.toPlaying();
    for (let i = 0; i < 10; i++) {
      x.controller.pause('user');
      x.clock.advance(50);
      x.controller.resume();
      x.clock.advance(50);
    }
    const preparesBefore = x.renderer.prepares.length;
    x.toReady();
    expect(x.snap().phase).toBe('READY');
    expect(x.renderer.prepares.length).toBe(preparesBefore + 1);
    x.clock.advance(READY_MAX_MS);
    x.renderer.lastPrepare().d.resolve(SIZE);
    await x.flush();
    expect(x.renderer.playbacks.filter((p) => p.cancels === 0)).toHaveLength(1);
    expect(settled(x.snap())).toBe(0);
  });
});

describe('P1-03 — finish / restart / route change / remount', () => {
  it('14. pause → finish → result saved once; late callbacks change nothing', async () => {
    const x = setup();
    x.start();
    await x.toAnswering();
    x.choose();
    x.clock.advance(FEEDBACK_MS);
    x.clock.advance(READY_MAX_MS);
    const pending = x.renderer.lastPrepare();
    x.controller.pause('user');
    x.controller.finishPractice();
    pending.d.reject(new Error('late'));
    await x.flush();
    expect(x.snap()).toMatchObject({ phase: 'GAME_OVER', interruption: null });
    expect(x.saved).toHaveLength(1);
    expect(x.saved[0]).toMatchObject({ rounds: 1 });
  });

  it('15. finish while a prepare is pending → no playback afterwards, saved once', async () => {
    const x = setup();
    x.start();
    await x.toAnswering();
    x.choose();
    x.clock.advance(FEEDBACK_MS + READY_MAX_MS);
    const pending = x.renderer.lastPrepare();
    const plays = x.renderer.playbacks.length;
    x.controller.finishPractice();
    pending.d.resolve(SIZE);
    await x.flush();
    expect(x.renderer.playbacks).toHaveLength(plays);
    expect(x.snap().phase).toBe('GAME_OVER');
    expect(x.saved).toHaveLength(1);
  });

  it('16. restart → callbacks of the previous session are ignored', async () => {
    const x = setup();
    x.start();
    await x.toPlaying();
    const oldPb = x.renderer.lastPlayback();
    x.start(); // restart
    oldPb.done.resolve({ status: 'error', message: 'old' });
    await x.flush();
    expect(x.snap()).toMatchObject({ phase: 'COUNTDOWN', interruption: null });
  });

  it('17. route change → late callbacks of the disposed session do nothing', async () => {
    const x = setup();
    x.start();
    x.toPreparePending();
    const pending = x.renderer.lastPrepare();
    x.controller.dispose('route-change');
    const clears = x.renderer.clears;
    pending.d.resolve(SIZE);
    await x.flush();
    expect(x.renderer.playbacks).toHaveLength(0);
    expect(x.renderer.clears).toBe(clears);
  });

  it('18. renderer remount → the old renderer’s callbacks never touch the new renderer', async () => {
    const x = setup();
    x.start();
    x.toPreparePending();
    const oldRenderer = x.renderer;
    const pending = oldRenderer.lastPrepare();
    const fresh = x.swapRenderer();
    pending.d.resolve(SIZE);
    await x.flush();
    expect(oldRenderer.playbacks).toHaveLength(0);
    expect(fresh.playbacks).toHaveLength(0);
    // The round that lost its renderer is voided (practice: paused), never left hanging.
    expect(x.snap().phase).toBe('PAUSED');
    x.controller.resume();
    x.toPreparePending();
    fresh.lastPrepare().d.resolve(SIZE);
    await x.flush();
    expect(fresh.playbacks).toHaveLength(1);
  });

  it('19. an error of the CURRENT attempt is still handled (renderer-error)', async () => {
    const x = setup();
    x.start();
    await x.toPlaying();
    x.renderer.lastPlayback().done.resolve({ status: 'error', message: 'boom' });
    await x.flush();
    expect(x.snap()).toMatchObject({ phase: 'INTERRUPTED', interruption: 'renderer-error' });
  });

  it('19b. a prepare failure of the CURRENT attempt is still handled', async () => {
    const x = setup();
    x.start();
    x.toPreparePending();
    x.renderer.lastPrepare().d.reject(new Error('no font'));
    await x.flush();
    expect(x.snap()).toMatchObject({ phase: 'INTERRUPTED', interruption: 'renderer-error' });
  });
});

describe('P1-03 — results stay correct', () => {
  it('20/21/22. a fixed round count saves once, paused time is excluded, Classic is untouched', async () => {
    const x = setup();
    x.start({ practice: cfg({ roundLimit: 10 }) });
    for (let round = 0; round < 10; round++) {
      await x.toAnswering();
      const stale = x.renderer.lastPlayback();
      if (round === 1) {
        // pause mid-answer for 10 s, then resume: this round is voided and replayed
        x.controller.pause('user');
        x.clock.advance(10_000);
        x.controller.resume();
        stale.done.resolve({ status: 'error', message: 'late' });
        await x.toAnswering();
      }
      x.choose();
      x.clock.advance(FEEDBACK_MS);
      await x.flush();
    }
    expect(x.snap().phase).toBe('GAME_OVER');
    expect(x.saved).toHaveLength(1);
    expect(x.saved[0]).toMatchObject({ rounds: 10, pausedMs: 10_000 });
    expect(x.storage.getItem(STORAGE_KEY)).toBeNull();
  });
});
