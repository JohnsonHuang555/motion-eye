/**
 * Phase 2D-1 (TD-01) — storage coordination units: lock lifecycle / failure, data epochs, write
 * sequence (freshness), coordinated sinks, repository snapshot. The real cross-tab behaviour is
 * covered by tests/e2e/concurrency.spec.ts (several pages of one browser context).
 */
import { describe, expect, it, vi } from 'vitest';
import { bumpEpochs, DATA_EPOCH_KEY, readEpoch } from '../storage/data-epoch';
import { coordinatedClassicSink, coordinatedPracticeSink } from '../storage/coordinated-sinks';
import {
  createLocalStorageRepository,
  STORAGE_KEY,
  type RecordSchemaV2,
} from '../storage/local-storage-repository';
import { createPracticeRepository } from '../storage/practice-repository';
import { createStorageLock, type LockManagerLike } from '../storage/storage-lock';
import { createWriteSequence, WRITE_SEQ_KEY } from '../storage/write-sequence';
import { MemoryStorage } from '../../testing/test-rig';
import { DEFAULT_PRACTICE_CONFIG } from '../../domain/practice';
import type { PracticeSummary } from '../../domain/practice-summary';
import type { GameRecord } from '../../domain/types';

/** A spec-like exclusive lock manager: FIFO queue, abort while waiting, async callbacks. */
class FakeLocks implements LockManagerLike {
  private queue: { cb: () => unknown; res: (v: unknown) => void; rej: (e: unknown) => void }[] = [];
  held = false;
  active = 0;
  maxActive = 0;
  request(
    _name: string,
    options: { mode: 'exclusive'; signal: AbortSignal },
    cb: () => unknown,
  ): Promise<unknown> {
    return new Promise((res, rej) => {
      if (options.signal.aborted) return rej(new DOMException('aborted', 'AbortError'));
      const entry = { cb, res, rej };
      options.signal.addEventListener('abort', () => {
        const i = this.queue.indexOf(entry);
        if (i >= 0) {
          this.queue.splice(i, 1);
          rej(new DOMException('aborted', 'AbortError'));
        }
      });
      this.queue.push(entry);
      this.pump();
    });
  }
  /** Another tab holds the lock until `release()`. */
  holdExternally(): () => void {
    let release!: () => void;
    const p = new Promise<void>((r) => (release = r));
    void this.request('x', { mode: 'exclusive', signal: new AbortController().signal }, () => p);
    return release;
  }
  private pump() {
    if (this.held) return;
    const e = this.queue.shift();
    if (!e) return;
    this.held = true;
    void (async () => {
      this.active += 1;
      this.maxActive = Math.max(this.maxActive, this.active);
      try {
        e.res(await e.cb());
      } catch (err) {
        e.rej(err);
      } finally {
        this.active -= 1;
        this.held = false;
        this.pump();
      }
    })();
  }
}

const record = (id: string): GameRecord => ({
  sessionId: id,
  rulesetVersion: 'gbs-0.1',
  contentType: 'number',
  mode: 'classic',
  seed: 1,
  isDebug: false,
  finalScore: 100,
  correctCount: 2,
  wrongCount: 3,
  timeoutCount: 1,
  totalAnswered: 5,
  accuracy: 0.4,
  highestPassedLevel: 1,
  reachedLevel: 2,
  maxCombo: 2,
  fastestSuccessfulBaseDurationMs: 2400,
  actualTravelDurationMs: 2600,
  gameDurationMs: 30_000,
  startedAt: 1,
  completedAt: 30_001,
});

const summary = (id: string): PracticeSummary => ({
  version: 1,
  id,
  startedAt: 1,
  completedAt: 60_001,
  config: DEFAULT_PRACTICE_CONFIG,
  rounds: 10,
  correct: 6,
  wrong: 3,
  timeouts: 1,
  accuracy: 0.6,
  maxStreak: 4,
  averageResponseMs: 1200,
  submitted: 9,
  effectiveMs: 55_000,
  pausedMs: 0,
  endedBy: 'limit',
});

function rig(locks: LockManagerLike | null = new FakeLocks(), timeoutMs = 5000) {
  const s = new MemoryStorage();
  const lock = createStorageLock({
    getLocks: () => locks,
    timeoutMs,
    sequence: null,
    getStorage: () => s,
  });
  const classic = coordinatedClassicSink(
    createLocalStorageRepository(() => s),
    {
      lock,
      getStorage: () => s,
    },
  );
  const practice = coordinatedPracticeSink(createPracticeRepository({ getStorage: () => s }), {
    lock,
    getStorage: () => s,
  });
  const games = () =>
    (JSON.parse(s.getItem(STORAGE_KEY) ?? 'null') as RecordSchemaV2 | null)?.lifetimeStats
      .totalGames ?? 0;
  return { s, lock, classic, practice, games };
}

describe('storage lock lifecycle', () => {
  it('serialises critical sections (never two at once) and returns their values', async () => {
    const locks = new FakeLocks();
    const lock = createStorageLock({ getLocks: () => locks, sequence: null });
    const out = await Promise.all(Array.from({ length: 20 }, (_, i) => lock.run(() => i * 2)));
    expect(out.map((o) => (o.ok ? o.value : -1))).toEqual(
      Array.from({ length: 20 }, (_, i) => i * 2),
    );
    expect(out.every((o) => o.ok && o.coordinated)).toBe(true);
    expect(locks.maxActive).toBe(1);
  });

  it('a lock held elsewhere past the timeout → lock-timeout, the critical section never runs', async () => {
    vi.useFakeTimers();
    const locks = new FakeLocks();
    const release = locks.holdExternally();
    const critical = vi.fn(() => 1);
    const p = createStorageLock({ getLocks: () => locks, timeoutMs: 300, sequence: null }).run(
      critical,
    );
    await vi.advanceTimersByTimeAsync(301);
    expect(await p).toEqual({ ok: false, error: 'lock-timeout' });
    expect(critical).not.toHaveBeenCalled();
    release();
    vi.useRealTimers();
  });

  it('a throwing critical section → lock-failed (never success), and the lock is released', async () => {
    const locks = new FakeLocks();
    const lock = createStorageLock({ getLocks: () => locks, sequence: null });
    expect(
      await lock.run(() => {
        throw new Error('boom');
      }),
    ).toEqual({ ok: false, error: 'lock-failed' });
    expect(await lock.run(() => 'next')).toMatchObject({ ok: true, value: 'next' });
  });

  it('a rejecting lock manager → lock-timeout / failed, never a claimed write', async () => {
    const lock = createStorageLock({
      getLocks: () => ({ request: () => Promise.reject(new DOMException('no', 'SecurityError')) }),
      sequence: null,
    });
    const critical = vi.fn(() => 1);
    expect((await lock.run(critical)).ok).toBe(false);
    expect(critical).not.toHaveBeenCalled();
  });

  it('no Web Locks → runs directly, flagged as not coordinated', async () => {
    const lock = createStorageLock({ getLocks: () => null, sequence: null });
    expect(lock.supported).toBe(false);
    expect(await lock.run(() => 7)).toEqual({ ok: true, value: 7, coordinated: false });
  });

  it('a critical section that starts another locked operation does not deadlock', async () => {
    const lock = createStorageLock({ getLocks: () => new FakeLocks(), sequence: null });
    let inner: Promise<unknown> | null = null;
    const outer = await lock.run(() => {
      inner = lock.run(() => 'inner'); // queued, runs after the outer section returns
      return 'outer';
    });
    expect(outer).toMatchObject({ ok: true, value: 'outer' });
    expect(await inner).toMatchObject({ ok: true, value: 'inner' });
  });
});

describe('data epochs', () => {
  it('start at 0, bump per scope, survive garbage', () => {
    const s = new MemoryStorage();
    expect(readEpoch(s, 'classic')).toBe(0);
    expect(bumpEpochs(s, ['classic'])).toBe(true);
    expect(bumpEpochs(s, ['classic', 'practice'])).toBe(true);
    expect([readEpoch(s, 'classic'), readEpoch(s, 'practice')]).toEqual([2, 1]);
    s.setItem(DATA_EPOCH_KEY, '{oops');
    expect(readEpoch(s, 'classic')).toBe(0);
    expect(readEpoch(null, 'classic')).toBe(0);
  });

  it('a failed marker write is reported', () => {
    const s = new MemoryStorage();
    s.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    expect(bumpEpochs(s, ['practice'])).toBe(false);
  });
});

describe('coordinated sinks', () => {
  it('concurrent saves are all kept and counted once each', async () => {
    const r = rig();
    const out = await Promise.all(
      Array.from({ length: 30 }, (_, i) => r.classic.save(record(`s${i}`))),
    );
    expect(out.every((o) => o.status === 'saved')).toBe(true);
    expect(r.games()).toBe(30);
  });

  it('the same session saved twice at once → one saved, one duplicate', async () => {
    const r = rig();
    const out = await Promise.all([r.classic.save(record('x')), r.classic.save(record('x'))]);
    expect(out.map((o) => o.status).sort()).toEqual(['duplicate', 'saved']);
    expect(r.games()).toBe(1);
  });

  it('a run started before a clear is refused (cleared); a later run saves', async () => {
    const r = rig();
    const before = r.classic.openTicket();
    bumpEpochs(r.s, ['classic']); // the clear (its key removal is tested in local-data tests)
    expect(await r.classic.save(record('old'), before)).toEqual({
      status: 'failed',
      error: 'cleared',
    });
    expect(r.games()).toBe(0);
    expect(await r.classic.save(record('new'), r.classic.openTicket())).toEqual({
      status: 'saved',
    });
    const p = r.practice.openTicket();
    bumpEpochs(r.s, ['practice']);
    expect(await r.practice.save(summary('p'), p)).toMatchObject({ error: 'cleared' });
    // scopes are independent: a practice clear never blocks a Classic run
    const c = r.classic.openTicket();
    bumpEpochs(r.s, ['practice']);
    expect(await r.classic.save(record('c'), c)).toEqual({ status: 'saved' });
  });

  it('a removed epoch marker never blocks later saves', async () => {
    const r = rig();
    bumpEpochs(r.s, ['classic']);
    const t = r.classic.openTicket();
    r.s.data.delete(DATA_EPOCH_KEY);
    expect(await r.classic.save(record('a'), t)).toEqual({ status: 'saved' });
  });

  it('lock timeout → failed lock-timeout, nothing written', async () => {
    vi.useFakeTimers();
    const locks = new FakeLocks();
    const release = locks.holdExternally();
    const r = rig(locks, 200);
    const p = r.classic.save(record('late'));
    await vi.advanceTimersByTimeAsync(201);
    expect(await p).toEqual({ status: 'failed', error: 'lock-timeout' });
    expect(r.s.getItem(STORAGE_KEY)).toBeNull();
    release();
    vi.useRealTimers();
  });

  it('storage unavailable / unknown schema keep their own failures under the lock', async () => {
    const r = rig();
    r.s.setItem(STORAGE_KEY, JSON.stringify({ version: 99 }));
    expect(await r.classic.save(record('a'))).toEqual({
      status: 'failed',
      error: 'unknown-version',
    });
    const blocked = coordinatedClassicSink(
      createLocalStorageRepository(() => null),
      {
        lock: createStorageLock({ getLocks: () => new FakeLocks(), sequence: null }),
        getStorage: () => null,
      },
    );
    expect(await blocked.save(record('b'))).toEqual({ status: 'failed', error: 'unavailable' });
  });
});

describe('write sequence (freshness across tabs)', () => {
  /** Minimal in-memory IndexedDB with one store, enough for get / put transactions. */
  function fakeIdb() {
    const data = new Map<string, unknown>();
    const store = {
      get: (k: string) => {
        const req = { result: data.get(k) } as IDBRequest;
        return req;
      },
      put: (v: unknown, k: string) => void data.set(k, v),
    };
    const db = {
      transaction: () => {
        const t = { objectStore: () => store, oncomplete: null as null | (() => void) };
        setTimeout(() => t.oncomplete?.());
        return t;
      },
    } as unknown as IDBDatabase;
    return {
      data,
      factory: {
        open: () => {
          const req: Partial<IDBOpenDBRequest> & { result?: unknown } = {};
          setTimeout(() => {
            req.result = db;
            (req.onsuccess as (() => void) | null)?.();
          });
          return req as IDBOpenDBRequest;
        },
      },
    };
  }

  it('waits until the localStorage mirror reaches the authoritative number', async () => {
    const idb = fakeIdb();
    idb.data.set('storage', 5);
    const s = new MemoryStorage();
    s.setItem(WRITE_SEQ_KEY, '4'); // this tab has not seen write #5 yet
    const seq = createWriteSequence({ getIdb: () => idb.factory, timeoutMs: 1000 });
    const view = seq.catchUp(s);
    setTimeout(() => s.setItem(WRITE_SEQ_KEY, '5'), 30); // the other tab's write arrives
    expect(await view).toEqual({ ok: true, seq: 5 });
  });

  it('never catching up → not ok (the operation is refused, nothing written)', async () => {
    const idb = fakeIdb();
    idb.data.set('storage', 9);
    const s = new MemoryStorage();
    s.setItem(WRITE_SEQ_KEY, '3');
    const seq = createWriteSequence({ getIdb: () => idb.factory, timeoutMs: 40 });
    expect(await seq.catchUp(s)).toEqual({ ok: false });
  });

  it('a lock with a lagging view fails the save instead of overwriting', async () => {
    const idb = fakeIdb();
    idb.data.set('storage', 2);
    const s = new MemoryStorage();
    s.setItem(WRITE_SEQ_KEY, '1');
    const lock = createStorageLock({
      getLocks: () => new FakeLocks(),
      sequence: createWriteSequence({ getIdb: () => idb.factory, timeoutMs: 30 }),
      getStorage: () => s,
    });
    const critical = vi.fn(() => 1);
    expect(await lock.run(critical)).toEqual({ ok: false, error: 'lock-failed' });
    expect(critical).not.toHaveBeenCalled();
  });

  it('after a write both copies advance; no IndexedDB → lock only; missing mirror → proceed', async () => {
    const idb = fakeIdb();
    const s = new MemoryStorage();
    const lock = createStorageLock({
      getLocks: () => new FakeLocks(),
      sequence: createWriteSequence({ getIdb: () => idb.factory }),
      getStorage: () => s,
    });
    await lock.run(() => 1);
    await lock.run(() => 2);
    expect(s.getItem(WRITE_SEQ_KEY)).toBe('2');
    expect(idb.data.get('storage')).toBe(2);
    expect(await createWriteSequence({ getIdb: () => null }).catchUp(s)).toEqual({
      ok: true,
      seq: 2,
    });
    s.data.delete(WRITE_SEQ_KEY);
    expect(await createWriteSequence({ getIdb: () => idb.factory }).catchUp(s)).toEqual({
      ok: true,
      seq: 2,
    });
  });
});

describe('repository snapshot (one read)', () => {
  it('reads the payload exactly once, never writes, and matches the separate queries', () => {
    const s = new MemoryStorage();
    const repo = createLocalStorageRepository(() => s);
    for (let i = 0; i < 3; i++) repo.save(record(`r${i}`));
    const getItem = vi.spyOn(s, 'getItem');
    const setItem = vi.spyOn(s, 'setItem');
    const snap = repo.snapshot();
    expect(getItem).toHaveBeenCalledTimes(1);
    expect(setItem).not.toHaveBeenCalled();
    expect(snap.records).toEqual(repo.list().value);
    expect(snap.lifetimeStats).toEqual(repo.lifetimeStats().value);
    expect(snap.rulesetBests).toEqual(repo.rulesetBests().value);
    expect(snap.health).toEqual(repo.health());
    expect(snap.error).toBeNull();
  });

  it('keeps unknown-schema protection, recovery notes and read-only recovery evaluation', () => {
    const s = new MemoryStorage();
    const repo = createLocalStorageRepository(() => s);
    repo.save(record('a'));
    const p = JSON.parse(s.getItem(STORAGE_KEY)!) as RecordSchemaV2;
    s.setItem(STORAGE_KEY, JSON.stringify({ ...p, recentSessionIds: 'x' }));
    const before = s.getItem(STORAGE_KEY);
    const snap = repo.snapshot();
    expect(snap.health).toMatchObject({ state: 'partial', issues: ['ledger'] });
    expect(snap.error).toBe('corrupted');
    expect(s.getItem(STORAGE_KEY)).toBe(before); // evaluation never writes
    repo.save(record('b')); // the recovery write
    expect(repo.snapshot().recoveryNote).toMatchObject({ issues: ['ledger'] });
    s.setItem(STORAGE_KEY, JSON.stringify({ version: 7 }));
    expect(repo.snapshot()).toMatchObject({
      health: { state: 'unsupported' },
      error: 'unknown-version',
      records: [],
    });
  });
});
