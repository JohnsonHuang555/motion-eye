/**
 * P1-01 / P2-01 (Phase 2D-1 review, ADR-001): transaction lifecycle of the game database.
 * Success is ONLY the transaction's `complete`; every other ending is a distinct failure and writes
 * nothing; timeouts abort, and a transaction that could not be aborted is `uncertain`.
 * Each test verifies the committed documents (raw IndexedDB reads), not only the API answer.
 * Engine: fake-indexeddb (spec implementation; NOT browser evidence — see tests/e2e/concurrency.spec.ts).
 */
import { describe, expect, it, vi } from 'vitest';
import { FullMemoryStorage } from '@/testing/full-storage';
import { createLocalDb, DOCUMENT_STORE, LOCAL_DB_NAME } from '../storage/local-db';
import { createAppLocalDb, createGameDataStore } from '../storage/local-db-repository';
import { STORAGE_KEY } from '../storage/local-storage-repository';
import {
  faultyEngine,
  freshEngine,
  holdWriteTransaction,
  payload,
  rawDocuments,
  record,
  type Faults,
} from './storage-fixtures';

function tab(engine: IDBFactory, o: { txTimeoutMs?: number; openTimeoutMs?: number } = {}) {
  const db = createAppLocalDb({
    getIndexedDB: () => engine,
    getLegacyStorage: () => new FullMemoryStorage(),
    ...o,
  });
  const notify = vi.fn();
  const store = createGameDataStore({ db, notify });
  const save = (id: string, o2: Parameters<typeof record>[1] = {}) =>
    store.saveClassic(record(id, o2), store.openTicket('classic', id));
  return { db, store, save, notify };
}

/** An engine that already holds two committed records (saved by a healthy tab). */
async function engineWithRecords() {
  const engine = freshEngine();
  const a = tab(engine);
  expect(await a.save('old-1', { finalScore: 500 })).toEqual({ status: 'saved' });
  expect(await a.save('old-2')).toEqual({ status: 'saved' });
  a.db.close();
  return engine;
}

/**
 * A tab whose engine injects `faults`. Transaction faults are switched on only after the tab opened
 * (so they hit the operation under test, not the one-time migration); open faults apply at once.
 */
async function faultyTab(faults: Faults, o: { txTimeoutMs?: number; openTimeoutMs?: number } = {}) {
  const engine = await engineWithRecords();
  const before = await rawDocuments(engine);
  const live: Faults = {};
  if (faults.openError) live.openError = true;
  if (faults.openBlocked) live.openBlocked = true;
  const t = tab(faultyEngine(engine, live), o);
  if (!live.openError && !live.openBlocked) {
    expect(await t.db.read(() => 1)).toEqual({ ok: true, value: 1 });
    Object.assign(live, faults);
  }
  return { engine, before, ...t };
}

describe('P1-01 — open failures', () => {
  it('IndexedDB unsupported → unavailable; nothing written anywhere', async () => {
    const legacy = new FullMemoryStorage();
    const db = createAppLocalDb({ getIndexedDB: () => null, getLegacyStorage: () => legacy });
    const store = createGameDataStore({ db, notify: vi.fn() });
    expect(await db.read(() => 1)).toMatchObject({ ok: false, error: 'unsupported' });
    expect(await store.openTicket('classic', 's')).toBeNull();
    expect(await store.saveClassic(record('s'), store.openTicket('classic', 's'))).toEqual({
      status: 'failed',
      error: 'unavailable', // no ticket because the database is unavailable — said as such
    });
    // a ticket from elsewhere does not help either, and there is NO localStorage fallback write
    const t = { scope: 'classic' as const, epoch: 'initial', sessionId: 's' };
    expect(await store.saveClassic(record('s'), t)).toEqual({
      status: 'failed',
      error: 'unavailable',
    });
    expect(legacy.data.size).toBe(0);
  });

  it('open failed → open-failed (save: unavailable); committed records untouched', async () => {
    const t = await faultyTab({ openError: true });
    expect(await t.db.read(() => 1)).toMatchObject({ ok: false, error: 'open-failed' });
    const ticket = { scope: 'classic' as const, epoch: 'initial', sessionId: 'n' };
    expect(await t.store.saveClassic(record('n'), ticket)).toEqual({
      status: 'failed',
      error: 'unavailable',
    });
    expect(await rawDocuments(t.engine)).toEqual(t.before);
    expect(t.notify).not.toHaveBeenCalled();
  });

  it('open blocked → open-blocked within the open timeout (never hangs)', async () => {
    const t = await faultyTab({ openBlocked: true }, { openTimeoutMs: 30 });
    expect(await t.db.read(() => 1)).toMatchObject({
      ok: false,
      error: 'open-blocked',
      phase: 'opening',
    });
  });

  it('a later open after a failure tries again (no stuck connection)', async () => {
    const engine = await engineWithRecords();
    let broken = true;
    const db = createAppLocalDb({
      getIndexedDB: () => (broken ? faultyEngine(engine, { openError: true }) : engine),
      getLegacyStorage: () => new FullMemoryStorage(),
    });
    expect(await db.read(() => 1)).toMatchObject({ ok: false, error: 'open-failed' });
    broken = false;
    expect(await db.read(() => 1)).toEqual({ ok: true, value: 1 });
  });
});

describe('P1-01 — synchronous throws are typed failures (never an exception)', () => {
  it('open() throwing → open-failed', async () => {
    const engine = {
      open: () => {
        throw new DOMException('denied', 'SecurityError');
      },
    } as unknown as IDBFactory;
    const db = createLocalDb({ getIndexedDB: () => engine });
    await expect(db.read(() => 1)).resolves.toMatchObject({ ok: false, error: 'open-failed' });
  });

  it('transaction() throwing (connection closing) → tx-failed, then a fresh connection is used', async () => {
    const engine = freshEngine();
    const db = createLocalDb({ getIndexedDB: () => engine });
    expect(await db.read(() => 1)).toEqual({ ok: true, value: 1 });
    const spy = vi
      .spyOn(Object.getPrototypeOf(await openedDb(engine)), 'transaction')
      .mockImplementationOnce(() => {
        throw new DOMException('closing', 'InvalidStateError');
      });
    await expect(db.read(() => 1)).resolves.toMatchObject({ ok: false, error: 'tx-failed' });
    spy.mockRestore();
    expect(await db.read(() => 2)).toEqual({ ok: true, value: 2 });
  });
});

async function openedDb(engine: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve) => {
    const req = engine.open(LOCAL_DB_NAME);
    req.onsuccess = () => {
      req.result.close();
      resolve(req.result);
    };
  });
}

describe('P1-01 — transaction failures write nothing', () => {
  it('read transaction failure → read-failed (readonly) / write-failed (save); data unchanged', async () => {
    const t = await faultyTab({ readError: true });
    expect(await t.db.read(() => 1)).toMatchObject({ ok: false, error: 'read-failed' });
    const r = await t.db.mutate(() => ({ value: 1, commit: true }));
    expect(r).toMatchObject({ ok: false, error: 'read-failed', phase: 'reading' });
    const ticket = { scope: 'classic' as const, epoch: 'initial', sessionId: 'n' };
    expect(await t.store.saveClassic(record('n'), ticket)).toEqual({
      status: 'failed',
      error: 'write-failed',
    });
    expect(await rawDocuments(t.engine)).toEqual(t.before);
  });

  it('write request failure → write-failed; the whole transaction is rolled back', async () => {
    const t = await faultyTab({ writeError: true });
    const outcome = await t.save('new');
    expect(outcome).toEqual({ status: 'failed', error: 'write-failed' });
    expect(await rawDocuments(t.engine)).toEqual(t.before);
    expect(t.notify).not.toHaveBeenCalled();
  });

  it('quota exceeded while writing → quota-exceeded; nothing written', async () => {
    const t = await faultyTab({ writeThrow: new DOMException('full', 'QuotaExceededError') });
    expect(await t.save('new')).toEqual({ status: 'failed', error: 'quota-exceeded' });
    expect(await rawDocuments(t.engine)).toEqual(t.before);
  });

  it('the staging step throws → tx-failed; staged changes are discarded', async () => {
    const engine = await engineWithRecords();
    const before = await rawDocuments(engine);
    const { db } = tab(engine);
    const r = await db.mutate((view) => {
      view.setItem(STORAGE_KEY, 'garbage');
      throw new Error('bug');
    });
    expect(r).toMatchObject({ ok: false, error: 'tx-failed' });
    expect(await rawDocuments(engine)).toEqual(before);
  });

  it('request success, then the transaction aborts → tx-aborted (never saved); nothing written', async () => {
    const t = await faultyTab({ abortAfterWriteSuccess: true });
    expect(await t.save('new')).toEqual({ status: 'failed', error: 'write-failed' });
    const docs = await rawDocuments(t.engine);
    expect(docs).toEqual(t.before);
    expect(payload(docs)!.records.map((r) => r.sessionId)).toEqual(['old-2', 'old-1']);
  });

  it('complete → saved, and only then; the committed payload holds the record exactly once', async () => {
    const engine = await engineWithRecords();
    const t = tab(engine);
    expect(await t.save('new', { finalScore: 900 })).toEqual({ status: 'saved' });
    expect(t.notify).toHaveBeenCalledWith(['classic']);
    const p = payload(await rawDocuments(engine))!;
    expect(p.records.map((r) => r.sessionId).sort()).toEqual(['new', 'old-1', 'old-2']);
    expect(p.lifetimeStats.totalGames).toBe(3);
    expect(p.rulesetBests['gbs-0.1']!.bestScore).toBe(900);
  });

  it('a failed save never produces a personal best; a later tab saves on top of the intact data', async () => {
    const t = await faultyTab({ writeError: true });
    expect(await t.save('lost', { finalScore: 9999 })).toMatchObject({ status: 'failed' });
    let p = payload(await rawDocuments(t.engine))!;
    expect(p.rulesetBests['gbs-0.1']!.bestScore).toBe(500); // not 9999
    const next = tab(t.engine);
    expect(await next.save('next')).toEqual({ status: 'saved' });
    p = payload(await rawDocuments(t.engine))!;
    expect(p.records.map((r) => r.sessionId).sort()).toEqual(['next', 'old-1', 'old-2']);
    expect(p.lifetimeStats.totalGames).toBe(3);
  });

  it('retrying a save is never counted twice (same session → duplicate)', async () => {
    const engine = freshEngine();
    const t = tab(engine);
    const ticket = t.store.openTicket('classic', 'r');
    expect(await t.store.saveClassic(record('r'), ticket)).toEqual({ status: 'saved' });
    expect(await t.store.saveClassic(record('r'), ticket)).toEqual({ status: 'duplicate' });
    const p = payload(await rawDocuments(engine))!;
    expect(p.records).toHaveLength(1);
    expect(p.lifetimeStats.totalGames).toBe(1);
  });
});

describe('P2-01 — timeouts and uncertain results', () => {
  it('a transaction queued past the timeout is aborted → timeout; nothing written later', async () => {
    const engine = await engineWithRecords();
    const before = await rawDocuments(engine);
    const t = tab(engine, { txTimeoutMs: 40 });
    expect(await t.db.read(() => 1)).toEqual({ ok: true, value: 1 }); // opened (migration done)
    const release = await holdWriteTransaction(engine);
    const ticket = { scope: 'classic' as const, epoch: 'initial', sessionId: 'slow' };
    const outcome = await t.store.saveClassic(record('slow'), ticket);
    expect(outcome).toEqual({ status: 'failed', error: 'timeout' });
    await release();
    await new Promise((r) => setTimeout(r, 30));
    expect(await rawDocuments(engine)).toEqual(before); // aborted: never committed afterwards
  });

  it('abort impossible → uncertain (not "failed"); a late completion is ignored and a retry is a duplicate', async () => {
    const engine = await engineWithRecords();
    const t = tab(faultyEngine(engine, { abortThrows: true }), { txTimeoutMs: 40 });
    expect(await t.db.read(() => 1)).toEqual({ ok: true, value: 1 });
    const release = await holdWriteTransaction(engine);
    const ticket = { scope: 'classic' as const, epoch: 'initial', sessionId: 'maybe' };
    const pending = t.store.saveClassic(record('maybe'), ticket);
    const outcome = await pending; // ~40 ms + the 1 s grace
    expect(outcome).toEqual({ status: 'failed', error: 'uncertain' });
    await release();
    await new Promise((r) => setTimeout(r, 50));
    // It DID commit late — which is exactly why the player is told "uncertain", not "not saved".
    const p = payload(await rawDocuments(engine))!;
    expect(p.records.filter((r) => r.sessionId === 'maybe')).toHaveLength(1);
    const retry = tab(engine);
    expect(await retry.store.saveClassic(record('maybe'), ticket)).toEqual({ status: 'duplicate' });
    expect(payload(await rawDocuments(engine))!.lifetimeStats.totalGames).toBe(3);
  }, 5000);
});

describe('P2-01 — versionchange / upgrade', () => {
  it('a newer version elsewhere closes this connection (no block); later calls fail cleanly', async () => {
    const engine = await engineWithRecords();
    const t = tab(engine);
    expect(await t.db.read(() => 1)).toEqual({ ok: true, value: 1 });
    const upgraded = await new Promise<string>((resolve) => {
      const req = engine.open(LOCAL_DB_NAME, 2);
      req.onblocked = () => resolve('blocked');
      req.onsuccess = () => {
        req.result.close();
        resolve('upgraded');
      };
    });
    expect(upgraded).toBe('upgraded'); // this tab let the upgrade through
    expect(await t.db.read(() => 1)).toMatchObject({ ok: false, error: 'open-failed' });
  });

  it('creates its store on first open (upgrade) and never touches other stores', async () => {
    const engine = freshEngine();
    const db = createLocalDb({ getIndexedDB: () => engine });
    expect(await db.read((v) => v.length)).toEqual({ ok: true, value: 0 });
    db.close();
    const names = await new Promise<string[]>((resolve) => {
      const req = engine.open(LOCAL_DB_NAME);
      req.onsuccess = () => {
        resolve([...req.result.objectStoreNames]);
        req.result.close();
      };
    });
    expect(names).toEqual([DOCUMENT_STORE]);
  });
});

describe('P1-02 — concurrent tabs (one engine, several connections)', () => {
  it('60 distinct sessions from 3 tabs at once: all kept, each counted once', async () => {
    const engine = freshEngine();
    const tabs = [tab(engine), tab(engine), tab(engine)];
    const ids = Array.from({ length: 60 }, (_, i) => `s${String(i).padStart(2, '0')}`);
    const outcomes = await Promise.all(ids.map((id, i) => tabs[i % 3]!.save(id)));
    expect(outcomes.every((o) => o.status === 'saved')).toBe(true);
    const p = payload(await rawDocuments(engine))!;
    expect(new Set(p.records.map((r) => r.sessionId)).size).toBe(60);
    expect(p.lifetimeStats.totalGames).toBe(60);
    expect(p.recentSessionIds).toHaveLength(60);
  });

  it('the same session saved from 3 tabs at once → exactly one saved, two duplicates', async () => {
    const engine = freshEngine();
    const tabs = [tab(engine), tab(engine), tab(engine)];
    const ticket = { scope: 'classic' as const, epoch: 'initial', sessionId: 'same' };
    const outcomes = await Promise.all(
      tabs.map((t) => t.store.saveClassic(record('same'), ticket)),
    );
    expect(outcomes.filter((o) => o.status === 'saved')).toHaveLength(1);
    expect(outcomes.filter((o) => o.status === 'duplicate')).toHaveLength(2);
    expect(payload(await rawDocuments(engine))!.lifetimeStats.totalGames).toBe(1);
  });
});
