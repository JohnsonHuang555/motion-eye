/**
 * Phase 2D-1 (+ review, ADR-001) — asynchronous save lifecycle: saves are IndexedDB transactions.
 * The result is locked by the engine before any save; the result screen never waits for storage; only
 * the current session's outcome is shown; a restart never cancels a pending save; a personal best is
 * shown as updated only after a confirmed save.
 */
import { describe, expect, it, vi } from 'vitest';
import { FEEDBACK_MS } from '../../domain/difficulty';
import { DEFAULT_PRACTICE_CONFIG, validatePracticeConfig } from '../../domain/practice';
import type { GameResult, SaveOutcome } from '../../domain/types';
import { feedbackEffects } from '../../hooks/use-feedback-effects';
import { buildResultModel } from '../../presentation/result-model';
import { createRig } from '../../testing/test-rig';
import type { GameSnapshot } from '../game-controller';
import { FullMemoryStorage } from '@/testing/full-storage';
import {
  classicSink,
  createAppLocalDb,
  createGameDataStore,
} from '../../infrastructure/storage/local-db-repository';
import {
  freshEngine,
  payload,
  rawDocuments,
} from '../../infrastructure/__tests__/storage-fixtures';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function asyncSink() {
  const calls: {
    record: GameResult;
    ticket: unknown;
    d: ReturnType<typeof deferred<SaveOutcome>>;
  }[] = [];
  let ticket = 0;
  return {
    calls,
    sink: {
      openTicket: vi.fn(() => ({ n: ++ticket })),
      save: vi.fn((record: GameResult, t: unknown) => {
        const d = deferred<SaveOutcome>();
        calls.push({ record, ticket: t, d });
        return d.promise;
      }),
    },
  };
}

type Rig = ReturnType<typeof createRig>;

/** One question, one life, a wrong answer → the run completes (final answer). */
async function loseOneLife(rig: Rig) {
  await rig.toAnswering();
  const q = rig.snap().question!;
  const seen = rig.seen();
  rig.controller.submitChoice(q.options!.find((o) => o !== seen)!);
}

describe('async Classic save', () => {
  it('pending → saved: the result is shown at once and never changes', async () => {
    const { sink, calls } = asyncSink();
    const rig = createRig({ repository: sink });
    rig.start({ startLives: 1 });
    await loseOneLife(rig);
    expect(rig.snap()).toMatchObject({ phase: 'FEEDBACK', save: { status: 'pending' } });
    rig.clock.advance(FEEDBACK_MS);
    const shown = rig.snap();
    expect(shown.phase).toBe('GAME_OVER');
    expect(shown.save).toEqual({ status: 'pending' });
    const result = shown.result;
    calls[0]!.d.resolve({ status: 'saved' });
    await rig.controller.saveSettled;
    expect(rig.snap().save).toEqual({ status: 'saved' });
    expect(rig.snap().result).toBe(result); // immutable
    expect(sink.save).toHaveBeenCalledTimes(1);
    expect(calls[0]!.ticket).toEqual({ n: 1 }); // ticket taken when the run started
  });

  it('restart while saving: the save still completes; its outcome never reaches the new run', async () => {
    const { sink, calls } = asyncSink();
    const rig = createRig({ repository: sink });
    rig.start({ startLives: 1 });
    await loseOneLife(rig);
    rig.clock.advance(FEEDBACK_MS);
    const old = rig.controller.saveSettled!;
    rig.start({ startLives: 1 }); // restart
    expect(rig.snap()).toMatchObject({ phase: 'COUNTDOWN', save: { status: 'not-saved' } });
    calls[0]!.d.resolve({ status: 'saved' });
    expect(await old).toEqual({ status: 'saved' });
    expect(rig.snap()).toMatchObject({ phase: 'COUNTDOWN', save: { status: 'not-saved' } });
    expect(sink.save).toHaveBeenCalledTimes(1);
    expect(sink.openTicket).toHaveBeenCalledTimes(2);
  });

  it('save failed / rejected / thrown → full result still shown with the failure', async () => {
    for (const fail of ['outcome', 'reject', 'throw'] as const) {
      const { sink, calls } = asyncSink();
      if (fail === 'throw')
        sink.save.mockImplementationOnce(() => {
          throw new Error('sync boom');
        });
      const rig = createRig({ repository: sink });
      rig.start({ startLives: 1 });
      await loseOneLife(rig);
      rig.clock.advance(FEEDBACK_MS);
      if (fail === 'outcome') calls[0]!.d.resolve({ status: 'failed', error: 'timeout' });
      if (fail === 'reject') calls[0]!.d.reject(new Error('x'));
      await rig.controller.saveSettled;
      await rig.flush();
      expect(rig.snap().phase).toBe('GAME_OVER');
      expect(rig.snap().result).not.toBeNull();
      expect(rig.snap().save).toEqual({
        status: 'failed',
        error: fail === 'outcome' ? 'timeout' : 'unknown',
      });
    }
  });

  it('debug runs never reach the sink and take no ticket', async () => {
    const { sink } = asyncSink();
    const rig = createRig({ repository: sink });
    rig.start({ isDebug: true, startLives: 1 });
    await loseOneLife(rig);
    rig.clock.advance(FEEDBACK_MS);
    expect(rig.snap().save).toEqual({ status: 'skipped-debug' });
    expect(sink.save).not.toHaveBeenCalled();
    expect(sink.openTicket).not.toHaveBeenCalled();
  });

  it('the ticket may be a promise (read at run start); a rejected ticket never breaks the run', async () => {
    const { sink, calls } = asyncSink();
    const t = deferred<unknown>();
    sink.openTicket.mockImplementationOnce(() => t.promise as never);
    const rig = createRig({ repository: sink });
    rig.start({ startLives: 1 });
    t.reject(new Error('db unavailable'));
    await loseOneLife(rig);
    rig.clock.advance(FEEDBACK_MS);
    expect(rig.snap().phase).toBe('GAME_OVER');
    expect(calls[0]!.ticket).toBe(t.promise); // handed over as is; the sink refuses it (invalid-ticket)
    calls[0]!.d.resolve({ status: 'failed', error: 'invalid-ticket' });
    await rig.controller.saveSettled;
    expect(rig.snap().save).toEqual({ status: 'failed', error: 'invalid-ticket' });
  });

  it('game over while another save is pending: each session keeps its own outcome', async () => {
    const { sink, calls } = asyncSink();
    const rig = createRig({ repository: sink });
    rig.start({ startLives: 1 });
    await loseOneLife(rig);
    rig.clock.advance(FEEDBACK_MS);
    rig.start({ startLives: 1 });
    await loseOneLife(rig);
    rig.clock.advance(FEEDBACK_MS);
    calls[1]!.d.resolve({ status: 'saved' });
    await rig.controller.saveSettled;
    calls[0]!.d.resolve({ status: 'failed', error: 'cleared' }); // the older one settles later
    await rig.flush();
    expect(rig.snap().save).toEqual({ status: 'saved' });
  });

  it('practice: asynchronous sink with its own ticket; Classic sink untouched', async () => {
    const classic = asyncSink();
    const practice = asyncSink();
    const rig = createRig({
      repository: classic.sink,
      practiceRepository: practice.sink as never,
    });
    rig.start({ practice: validatePracticeConfig({ ...DEFAULT_PRACTICE_CONFIG, roundLimit: 10 }) });
    await rig.toAnswering();
    rig.controller.submitChoice(rig.seen());
    rig.clock.advance(FEEDBACK_MS);
    rig.controller.finishPractice();
    expect(rig.snap()).toMatchObject({ phase: 'GAME_OVER', save: { status: 'pending' } });
    practice.calls[0]!.d.resolve({ status: 'saved' });
    await rig.controller.saveSettled;
    expect(rig.snap().save).toEqual({ status: 'saved' });
    expect(classic.sink.save).not.toHaveBeenCalled();
    expect(practice.sink.openTicket).toHaveBeenCalledTimes(1);
  });
});

describe('personal best only after a confirmed save', () => {
  const result = { finalScore: 900, isDebug: false } as GameResult;
  it('result model: every failure (timeout / uncertain / cleared / write-failed) → never a new best', () => {
    for (const error of ['timeout', 'cleared', 'write-failed', 'unavailable'] as const)
      expect(buildResultModel(result, [], 500, { status: 'failed', error }).best).toMatchObject({
        kind: 'new-best-unsaved',
        reason: 'failed',
      });
    // uncertain: never a new best, and never claimed as "not saved" either
    expect(
      buildResultModel(result, [], 500, { status: 'failed', error: 'uncertain' }).best,
    ).toMatchObject({ kind: 'new-best-unsaved', reason: 'uncertain' });
  });

  it('result model: pending → "not updated yet" (pending), saved → new best', () => {
    expect(buildResultModel(result, [], 500, { status: 'pending' }).best).toMatchObject({
      kind: 'new-best-unsaved',
      reason: 'pending',
    });
    expect(buildResultModel(result, [], 500, { status: 'saved' }).best).toMatchObject({
      kind: 'new-best',
    });
  });

  it('sound: nothing while pending; the new-best sound once the save is confirmed', () => {
    const base = { mode: 'classic', result, feedback: null } as unknown as GameSnapshot;
    const playing = { ...base, phase: 'FEEDBACK', save: { status: 'pending' } } as GameSnapshot;
    const pending = { ...base, phase: 'GAME_OVER', save: { status: 'pending' } } as GameSnapshot;
    const saved = { ...base, phase: 'GAME_OVER', save: { status: 'saved' } } as GameSnapshot;
    const failed = {
      ...base,
      phase: 'GAME_OVER',
      save: { status: 'failed', error: 'uncertain' },
    } as GameSnapshot;
    expect(feedbackEffects(playing, pending, 500).sounds).toEqual([]);
    expect(feedbackEffects(pending, saved, 500).sounds).toEqual(['newBest']);
    expect(feedbackEffects(pending, failed, 500).sounds).toEqual(['gameOver']);
    expect(feedbackEffects(playing, saved, 500).sounds).toEqual(['newBest']); // sync sinks
  });
});

describe('controller + real transactional store (fake-indexeddb engine)', () => {
  async function storeOn(engine: IDBFactory | null) {
    const db = createAppLocalDb({
      getIndexedDB: () => engine,
      getLegacyStorage: () => new FullMemoryStorage(),
    });
    return createGameDataStore({ db, notify: () => undefined });
  }

  it('a clear committed during the run: the result is shown, the save is refused, nothing written', async () => {
    const engine = freshEngine();
    const store = await storeOn(engine);
    const rig = createRig({ repository: classicSink(store) });
    rig.start({ startLives: 1 });
    await rig.flush();
    expect((await store.clearScopes(['classic'])).ok).toBe(true); // e.g. another tab's Clear All
    await loseOneLife(rig);
    rig.clock.advance(FEEDBACK_MS);
    expect(rig.snap().phase).toBe('GAME_OVER');
    expect(rig.snap().result).not.toBeNull();
    await rig.controller.saveSettled;
    expect(rig.snap().save).toEqual({ status: 'failed', error: 'cleared' });
    expect(payload(await rawDocuments(engine))).toBeNull();
  });

  it('IndexedDB unavailable: the run plays to the end, the result is shown, "not saved"', async () => {
    const rig = createRig({ repository: classicSink(await storeOn(null)) });
    rig.start({ startLives: 1 });
    await loseOneLife(rig);
    rig.clock.advance(FEEDBACK_MS);
    await rig.controller.saveSettled;
    expect(rig.snap().phase).toBe('GAME_OVER');
    expect(rig.snap().result).not.toBeNull();
    expect(rig.snap().save).toEqual({ status: 'failed', error: 'unavailable' });
  });

  it('a normal run is saved exactly once', async () => {
    const engine = freshEngine();
    const rig = createRig({ repository: classicSink(await storeOn(engine)) });
    rig.start({ startLives: 1 });
    await loseOneLife(rig);
    rig.clock.advance(FEEDBACK_MS);
    await rig.controller.saveSettled;
    expect(rig.snap().save).toEqual({ status: 'saved' });
    const p = payload(await rawDocuments(engine))!;
    expect(p.records).toHaveLength(1);
    expect(p.lifetimeStats.totalGames).toBe(1);
  });
});
