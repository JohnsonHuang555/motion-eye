/**
 * P1-03 / P2-03 (Phase 2D-1 review, ADR-001): data epochs, save tickets and clears on the
 * transactional store. A clear replaces the scope token AND deletes the scope's documents in one
 * transaction; a save writes only if its ticket still matches, in its own transaction. Every test
 * checks the committed documents. Engine: fake-indexeddb (not browser evidence).
 */
import { describe, expect, it, vi } from 'vitest';
import { FullMemoryStorage } from '@/testing/full-storage';
import { DATA_EPOCH_KEY } from '../storage/data-epoch';
import { createAppLocalDb, createGameDataStore } from '../storage/local-db-repository';
import { CORRUPTED_BACKUP_PREFIX, STORAGE_KEY } from '../storage/local-storage-repository';
import { PRACTICE_HISTORY_KEY } from '../storage/practice-repository';
import {
  faultyEngine,
  freshEngine,
  payload,
  rawDocuments,
  record,
  summary,
  type Faults,
} from './storage-fixtures';

function tab(engine: IDBFactory) {
  const db = createAppLocalDb({
    getIndexedDB: () => engine,
    getLegacyStorage: () => new FullMemoryStorage(),
  });
  const notify = vi.fn();
  return { db, notify, store: createGameDataStore({ db, notify }) };
}

/** A tab whose transaction faults switch on after it opened. */
async function faultyTab(engine: IDBFactory, faults: Faults) {
  const live: Faults = {};
  const t = tab(faultyEngine(engine, live));
  expect(await t.db.read(() => 1)).toEqual({ ok: true, value: 1 });
  Object.assign(live, faults);
  return t;
}

async function putRaw(engine: IDBFactory, key: string, value: string) {
  const t = tab(engine);
  const r = await t.db.mutate((v) => {
    v.setItem(key, value);
    return { value: null, commit: true };
  });
  expect(r.ok).toBe(true);
  t.db.close();
}

const ids = (docs: Map<string, string>) => payload(docs)?.records.map((r) => r.sessionId) ?? [];

describe('P2-03 — save tickets', () => {
  it('a missing epoch document = initial; the ticket is bound to its scope and session', async () => {
    const { store } = tab(freshEngine());
    expect(await store.openTicket('classic', 's1')).toEqual({
      scope: 'classic',
      epoch: 'initial',
      sessionId: 's1',
    });
    const t = await store.openTicket('classic', 's1');
    // another session's ticket, another scope's ticket, no ticket, a rejected ticket: never saved
    expect(await store.saveClassic(record('s2'), t)).toEqual({
      status: 'failed',
      error: 'invalid-ticket',
    });
    expect(await store.saveClassic(record('s1'), { ...t!, scope: 'practice' })).toMatchObject({
      error: 'invalid-ticket',
    });
    expect(await store.saveClassic(record('s1'), null)).toMatchObject({ error: 'invalid-ticket' });
    expect(await store.saveClassic(record('s1'), Promise.reject(new Error('x')))).toMatchObject({
      error: 'invalid-ticket',
    });
    expect(await store.saveClassic(record('s1'), { ...t!, epoch: 'bad token!' })).toMatchObject({
      error: 'invalid-ticket',
    });
    expect(await store.saveClassic(record('s1'), t)).toEqual({ status: 'saved' });
  });

  it('a ticket read asynchronously at run start is used as is (never refreshed on retry)', async () => {
    const engine = freshEngine();
    const a = tab(engine);
    const ticket = a.store.openTicket('classic', 'run'); // a promise, as handed over at run start
    expect(await ticket).toMatchObject({ epoch: 'initial' });
    await tab(engine).store.clearScopes(['classic']); // committed AFTER the ticket was read
    // the run's (old) ticket is refused on every retry — a fresh ticket would undo the clear
    expect(await a.store.saveClassic(record('run'), ticket)).toEqual({
      status: 'failed',
      error: 'cleared',
    });
    expect(await a.store.saveClassic(record('run'), ticket)).toMatchObject({ error: 'cleared' });
    expect(payload(await rawDocuments(engine))).toBeNull();
  });

  it('corrupted epoch document: no tickets, saves refused, data untouched — until a clear repairs it', async () => {
    const engine = freshEngine();
    const a = tab(engine);
    expect(await a.store.saveClassic(record('a'), a.store.openTicket('classic', 'a'))).toEqual({
      status: 'saved',
    });
    const t = await a.store.openTicket('classic', 'b');
    await putRaw(engine, DATA_EPOCH_KEY, '{"version":2,"classic":5}');
    const before = await rawDocuments(engine);
    expect(await a.store.openTicket('classic', 'c')).toBeNull();
    expect(await a.store.saveClassic(record('b'), t)).toEqual({
      status: 'failed',
      error: 'corrupted',
    });
    expect(await rawDocuments(engine)).toEqual(before);
    expect((await a.store.clearScopes(['practice'])).ok).toBe(true); // rewrites every token
    const epochs = JSON.parse((await rawDocuments(engine)).get(DATA_EPOCH_KEY)!);
    expect(epochs.version).toBe(2);
    expect(epochs.classic).not.toBe('initial');
    expect(ids(await rawDocuments(engine))).toEqual(['a']); // classic data kept (not cleared)
    expect(await a.store.saveClassic(record('d'), a.store.openTicket('classic', 'd'))).toEqual({
      status: 'saved',
    });
  });
});

describe('P1-03 — clear vs save ordering (no resurrection)', () => {
  it('pending save → clear: refused (cleared); nothing comes back', async () => {
    const engine = freshEngine();
    const a = tab(engine);
    await a.store.saveClassic(record('old'), a.store.openTicket('classic', 'old'));
    const ticket = await a.store.openTicket('classic', 'pending');
    const clear = await tab(engine).store.clearScopes(['classic']);
    expect(clear).toMatchObject({ ok: true });
    expect(await a.store.saveClassic(record('pending'), ticket)).toEqual({
      status: 'failed',
      error: 'cleared',
    });
    const docs = await rawDocuments(engine);
    expect(docs.has(STORAGE_KEY)).toBe(false);
    expect(a.notify).toHaveBeenCalledTimes(1); // the first save only; the refused save never notifies
  });

  it('clear → run started afterwards: saved normally', async () => {
    const engine = freshEngine();
    const a = tab(engine);
    await a.store.clearScopes(['classic']);
    expect(
      await a.store.saveClassic(record('after'), a.store.openTicket('classic', 'after')),
    ).toEqual({
      status: 'saved',
    });
    expect(ids(await rawDocuments(engine))).toEqual(['after']);
  });

  it('clear failure (aborted / quota / write error): token unchanged, data intact, pending saves still save', async () => {
    for (const faults of [
      { abortAfterWriteSuccess: true },
      { writeThrow: new DOMException('full', 'QuotaExceededError') },
      { writeThrow: new DOMException('denied', 'SecurityError') },
      { writeError: true },
    ] satisfies Faults[]) {
      const engine = freshEngine();
      const a = tab(engine);
      await a.store.saveClassic(record('kept'), a.store.openTicket('classic', 'kept'));
      const ticket = await a.store.openTicket('classic', 'pending');
      const before = await rawDocuments(engine);
      const broken = await faultyTab(engine, faults);
      const r = await broken.store.clearScopes(['classic']);
      expect(r.ok).toBe(false);
      expect(broken.notify).not.toHaveBeenCalled();
      expect(await rawDocuments(engine)).toEqual(before);
      expect(await a.store.saveClassic(record('pending'), ticket)).toEqual({ status: 'saved' });
      expect(ids(await rawDocuments(engine)).sort()).toEqual(['kept', 'pending']);
    }
  });

  it('scopes are isolated: clearing Classic keeps practice history and practice tickets', async () => {
    const engine = freshEngine();
    const a = tab(engine);
    await a.store.saveClassic(record('c'), a.store.openTicket('classic', 'c'));
    await a.store.savePractice(summary('p1'), a.store.openTicket('practice', 'p1'));
    const practiceTicket = await a.store.openTicket('practice', 'p2');
    await putRaw(engine, `${CORRUPTED_BACKUP_PREFIX}1:x`, 'old backup');
    const r = await a.store.clearScopes(['classic']);
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect([...r.removed].sort()).toEqual([STORAGE_KEY, `${CORRUPTED_BACKUP_PREFIX}1:x`]);
    expect(await a.store.savePractice(summary('p2'), practiceTicket)).toEqual({ status: 'saved' });
    const docs = await rawDocuments(engine);
    expect(docs.has(STORAGE_KEY)).toBe(false);
    expect(docs.get(PRACTICE_HISTORY_KEY)).toContain('p1');
    expect(docs.get(PRACTICE_HISTORY_KEY)).toContain('p2');
  });

  it('clear all (both scopes) in one transaction: every game document and backup gone, tokens new', async () => {
    const engine = freshEngine();
    const a = tab(engine);
    await a.store.saveClassic(record('c'), a.store.openTicket('classic', 'c'));
    await a.store.savePractice(summary('p'), a.store.openTicket('practice', 'p'));
    const r = await a.store.clearScopes(['classic', 'practice']);
    expect(r.ok).toBe(true);
    const docs = await rawDocuments(engine);
    expect([...docs.keys()].sort()).toEqual([DATA_EPOCH_KEY, 'motion-eye:migration']);
    expect(a.notify).toHaveBeenLastCalledWith(['classic', 'practice']);
  });
});

describe('P1-02 / P1-03 — 3 tabs, 54 saves, a clear in the middle', () => {
  it('the final data equals exactly the saves that committed after the clear; nothing is double counted', async () => {
    const engine = freshEngine();
    const tabs = [tab(engine), tab(engine), tab(engine)];
    for (const t of tabs) expect((await t.db.read(() => 1)).ok).toBe(true); // all tabs open
    const sessions = Array.from({ length: 54 }, (_, i) => `m${i}`);
    // every run takes its ticket when it starts: 27 before the clear starts, 27 after it committed
    const early = sessions.slice(0, 27);
    const late = sessions.slice(27);
    const earlyTickets = early.map((id, i) => tabs[i % 3]!.store.openTicket('classic', id));
    const earlySaves = early.map((id, i) =>
      tabs[i % 3]!.store.saveClassic(record(id), earlyTickets[i]!),
    );
    const clear = await tabs[1]!.store.clearScopes(['classic']);
    expect(clear.ok).toBe(true);
    const lateSaves = late.map((id, i) =>
      tabs[i % 3]!.store.saveClassic(record(id), tabs[i % 3]!.store.openTicket('classic', id)),
    );
    const outcomes = await Promise.all([...earlySaves, ...lateSaves]);
    const byId = new Map(sessions.map((id, i) => [id, outcomes[i]!.status]));
    const docs = await rawDocuments(engine);
    const present = new Set(ids(docs));
    // the early tickets were read before the clear (same order as the transactions)
    for (const t of await Promise.all(earlyTickets)) expect(t!.epoch).toBe('initial');
    // every late run is saved and present
    for (const id of late) {
      expect(byId.get(id)).toBe('saved');
      expect(present.has(id)).toBe(true);
    }
    // an early run is saved-then-cleared or refused as `cleared`: never present (no resurrection)
    for (const id of early) {
      expect(present.has(id)).toBe(false);
      const o = outcomes[sessions.indexOf(id)]!;
      if (o.status === 'failed') expect(o.error).toBe('cleared');
      else expect(o.status).toBe('saved');
    }
    const p = payload(docs)!;
    expect(p.records).toHaveLength(27);
    expect(p.lifetimeStats.totalGames).toBe(27); // stats agree with the records: no ghosts
    expect(new Set(p.recentSessionIds)).toEqual(new Set(late));
  });
});
