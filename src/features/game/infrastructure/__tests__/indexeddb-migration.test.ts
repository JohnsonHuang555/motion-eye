/**
 * One-time migration of legacy localStorage game data into IndexedDB (Phase 2D-1 review, ADR-001,
 * docs/INDEXEDDB_MIGRATION.md). Lifecycle: detect → read / import raw documents + marker in ONE
 * transaction → verify → authoritative → clean up the legacy keys. Every test checks the committed
 * documents and the legacy storage afterwards. Engine: fake-indexeddb (not browser evidence).
 */
import { describe, expect, it, vi } from 'vitest';
import { FullMemoryStorage } from '@/testing/full-storage';
import { DATA_EPOCH_KEY } from '../storage/data-epoch';
import { MIGRATION_KEY, OBSOLETE_COORDINATION_DB } from '../storage/local-db';
import {
  createAppLocalDb,
  createGameDataStore,
  LEGACY_WRITE_SEQ_KEY,
} from '../storage/local-db-repository';
import {
  CORRUPTED_BACKUP_PREFIX,
  createLocalStorageRepository,
  STORAGE_KEY,
} from '../storage/local-storage-repository';
import {
  createPracticeRepository,
  PRACTICE_CONFIG_KEY,
  PRACTICE_HISTORY_KEY,
} from '../storage/practice-repository';
import {
  faultyEngine,
  freshEngine,
  payload,
  rawDocuments,
  record,
  summary,
  type Faults,
} from './storage-fixtures';

function openTab(engine: IDBFactory, legacy: FullMemoryStorage | null) {
  const db = createAppLocalDb({ getIndexedDB: () => engine, getLegacyStorage: () => legacy });
  const store = createGameDataStore({ db, notify: vi.fn() });
  return { db, store };
}

/** Legacy localStorage as the pre-review app wrote it (real repositories). */
function legacyWith(classicIds: string[], practiceIds: string[] = []) {
  const s = new FullMemoryStorage();
  const classic = createLocalStorageRepository({ getStorage: () => s });
  for (const id of classicIds) classic.save(record(id));
  const practice = createPracticeRepository({ getStorage: () => s });
  for (const id of practiceIds) practice.save(summary(id));
  return s;
}

const marker = (docs: Map<string, string>) =>
  JSON.parse(docs.get(MIGRATION_KEY) ?? 'null') as { keys: string[] } | null;

describe('migration — data shapes', () => {
  it('first-time user: marker only, nothing imported, legacy untouched', async () => {
    const engine = freshEngine();
    const legacy = new FullMemoryStorage();
    legacy.setItem('other-app:token', 'keep');
    const { db } = openTab(engine, legacy);
    expect(await db.read((v) => v.length)).toEqual({ ok: true, value: 1 });
    const docs = await rawDocuments(engine);
    expect([...docs.keys()]).toEqual([MIGRATION_KEY]);
    expect(marker(docs)!.keys).toEqual([]);
    expect(legacy.getItem('other-app:token')).toBe('keep');
  });

  it('V2 with more than 200 games, several rulesets, practice history and preferences', async () => {
    const legacy = legacyWith(
      Array.from({ length: 230 }, (_, i) => `g${i}`),
      ['p1', 'p2'],
    );
    const repo = createLocalStorageRepository({ getStorage: () => legacy });
    repo.save(record('old-ruleset', { rulesetVersion: 'gbs-0.0', finalScore: 7777 }));
    legacy.setItem(PRACTICE_CONFIG_KEY, '{"keep":"pref"}');
    const before = {
      classic: legacy.getItem(STORAGE_KEY)!,
      practice: legacy.getItem(PRACTICE_HISTORY_KEY)!,
    };
    const engine = freshEngine();
    const { store } = openTab(engine, legacy);
    const r = await store.readDocuments();
    expect(r.ok).toBe(true);
    const docs = await rawDocuments(engine);
    // imported byte for byte: nothing re-derived, nothing lost
    expect(docs.get(STORAGE_KEY)).toBe(before.classic);
    expect(docs.get(PRACTICE_HISTORY_KEY)).toBe(before.practice);
    const p = payload(docs)!;
    expect(p.lifetimeStats.totalGames).toBe(231); // beyond the 200 stored records
    expect(p.records).toHaveLength(200);
    expect(Object.keys(p.rulesetBests).sort()).toEqual(['gbs-0.0', 'gbs-0.1']);
    // legacy game keys removed after verification; preferences stay in localStorage
    expect(legacy.getItem(STORAGE_KEY)).toBeNull();
    expect(legacy.getItem(PRACTICE_HISTORY_KEY)).toBeNull();
    expect(legacy.getItem(PRACTICE_CONFIG_KEY)).toBe('{"keep":"pref"}');
  });

  it('V1 payload: imported as is, upgraded to V2 by the first transactional save', async () => {
    const legacy = new FullMemoryStorage();
    const v1 = { version: 1, records: [record('v1-a'), record('v1-b')] };
    legacy.setItem(STORAGE_KEY, JSON.stringify(v1));
    const engine = freshEngine();
    const { store } = openTab(engine, legacy);
    expect(await store.saveClassic(record('new'), store.openTicket('classic', 'new'))).toEqual({
      status: 'saved',
    });
    const p = payload(await rawDocuments(engine))!;
    expect(p.version).toBe(2);
    expect(p.records.map((r) => r.sessionId).sort()).toEqual(['new', 'v1-a', 'v1-b']);
    expect(p.lifetimeStats.totalGames).toBe(3);
  });

  it('recovery note and corrupted backups survive the move', async () => {
    const legacy = legacyWith(['a', 'b']);
    const raw = JSON.parse(legacy.getItem(STORAGE_KEY)!);
    legacy.setItem(STORAGE_KEY, JSON.stringify({ ...raw, recentSessionIds: 'broken' }));
    createLocalStorageRepository({ getStorage: () => legacy }).save(record('c')); // recovery write
    const legacyKeys = [...legacy.data.keys()].sort();
    expect(legacyKeys.some((k) => k.startsWith(CORRUPTED_BACKUP_PREFIX))).toBe(true);
    const noteBefore = JSON.parse(legacy.getItem(STORAGE_KEY)!).meta.recovery;
    expect(noteBefore).toBeTruthy();
    const engine = freshEngine();
    await openTab(engine, legacy).store.readDocuments();
    const docs = await rawDocuments(engine);
    expect(payload(docs)!.meta.recovery).toEqual(noteBefore);
    expect([...docs.keys()].filter((k) => k.startsWith(CORRUPTED_BACKUP_PREFIX))).toHaveLength(1);
    expect(legacy.data.size).toBe(0);
  });

  it('corrupted and unknown-schema data are moved unchanged (never "fixed" or dropped by the move)', async () => {
    for (const bad of ['{not json', JSON.stringify({ version: 7, from: 'future' })]) {
      const legacy = new FullMemoryStorage();
      legacy.setItem(STORAGE_KEY, bad);
      const engine = freshEngine();
      const { store } = openTab(engine, legacy);
      await store.readDocuments();
      expect((await rawDocuments(engine)).get(STORAGE_KEY)).toBe(bad);
    }
    // unknown schema: saves are refused and the document is never overwritten
    const legacy = new FullMemoryStorage();
    const future = JSON.stringify({ version: 7, from: 'future' });
    legacy.setItem(STORAGE_KEY, future);
    const engine = freshEngine();
    const { store } = openTab(engine, legacy);
    expect(await store.saveClassic(record('x'), store.openTicket('classic', 'x'))).toEqual({
      status: 'failed',
      error: 'unknown-version',
    });
    expect((await rawDocuments(engine)).get(STORAGE_KEY)).toBe(future);
  });

  it('legacy v1 data epoch is converted; obsolete coordination markers and database are removed', async () => {
    const legacy = legacyWith(['a']);
    legacy.setItem(DATA_EPOCH_KEY, JSON.stringify({ version: 1, classic: 3, practice: 1 }));
    legacy.setItem(LEGACY_WRITE_SEQ_KEY, '12');
    const engine = freshEngine();
    const del = vi.spyOn(engine, 'deleteDatabase');
    await openTab(engine, legacy).store.readDocuments();
    const docs = await rawDocuments(engine);
    expect(JSON.parse(docs.get(DATA_EPOCH_KEY)!)).toEqual({
      version: 2,
      classic: 'legacy-3',
      practice: 'legacy-1',
    });
    expect(legacy.getItem(LEGACY_WRITE_SEQ_KEY)).toBeNull();
    expect(legacy.getItem(DATA_EPOCH_KEY)).toBeNull();
    expect(del).toHaveBeenCalledWith(OBSOLETE_COORDINATION_DB);
  });
});

describe('migration — failures, retries and tabs', () => {
  it('aborted migration: the DB stays unusable for this open, legacy is kept; the next open retries', async () => {
    const legacy = legacyWith(['a', 'b']);
    const before = legacy.getItem(STORAGE_KEY);
    const engine = freshEngine();
    const faults: Faults = { abortAfterWriteSuccess: true };
    const broken = openTab(faultyEngine(engine, faults), legacy);
    expect(await broken.db.read(() => 1)).toMatchObject({ ok: false, error: 'migration-failed' });
    expect(await broken.store.openTicket('classic', 'x')).toBeNull(); // no save may proceed
    expect(legacy.getItem(STORAGE_KEY)).toBe(before);
    expect((await rawDocuments(engine)).size).toBe(0); // nothing half-imported, no marker
    // retry (refresh) on a healthy engine
    const { store } = openTab(engine, legacy);
    expect((await store.readDocuments()).ok).toBe(true);
    expect(payload(await rawDocuments(engine))!.lifetimeStats.totalGames).toBe(2);
    expect(legacy.getItem(STORAGE_KEY)).toBeNull();
  });

  it('a write error during migration is a failure, not a partial import', async () => {
    const legacy = legacyWith(['a'], ['p']);
    const engine = freshEngine();
    const { db } = openTab(faultyEngine(engine, { writeError: true }), legacy);
    expect(await db.read(() => 1)).toMatchObject({ ok: false, error: 'migration-failed' });
    expect((await rawDocuments(engine)).size).toBe(0);
    expect(legacy.getItem(PRACTICE_HISTORY_KEY)).not.toBeNull();
  });

  it('interrupted after commit (cleanup never ran): never imported twice, never double counted', async () => {
    const legacy = legacyWith(['a', 'b']);
    const engine = freshEngine();
    // tab 1 migrates but its legacy cleanup fails (e.g. closed / storage denied)
    const stuck = Object.assign(Object.create(legacy) as FullMemoryStorage, {
      removeItem: () => {
        throw new DOMException('denied', 'SecurityError');
      },
    });
    stuck.data = legacy.data;
    await openTab(engine, stuck).store.readDocuments();
    expect(legacy.getItem(STORAGE_KEY)).not.toBeNull(); // left behind
    // refresh: a new connection sees the marker and does not import again
    const { store } = openTab(engine, legacy);
    expect(await store.saveClassic(record('c'), store.openTicket('classic', 'c'))).toEqual({
      status: 'saved',
    });
    const p = payload(await rawDocuments(engine))!;
    expect(p.lifetimeStats.totalGames).toBe(3);
    expect(new Set(p.records.map((r) => r.sessionId))).toEqual(new Set(['a', 'b', 'c']));
  });

  it('three tabs opening at once: exactly one import, identical results everywhere', async () => {
    const legacy = legacyWith(['a', 'b', 'c'], ['p']);
    const engine = freshEngine();
    const tabs = [openTab(engine, legacy), openTab(engine, legacy), openTab(engine, legacy)];
    const reads = await Promise.all(tabs.map((t) => t.store.readDocuments()));
    expect(reads.every((r) => r.ok)).toBe(true);
    const docs = await rawDocuments(engine);
    expect(payload(docs)!.lifetimeStats.totalGames).toBe(3);
    expect(marker(docs)!.keys.sort()).toEqual([PRACTICE_HISTORY_KEY, STORAGE_KEY].sort());
    // and concurrent saves right after the import are all kept
    const outcomes = await Promise.all(
      tabs.map((t, i) =>
        t.store.saveClassic(record(`n${i}`), t.store.openTicket('classic', `n${i}`)),
      ),
    );
    expect(outcomes.every((o) => o.status === 'saved')).toBe(true);
    expect(payload(await rawDocuments(engine))!.lifetimeStats.totalGames).toBe(6);
  });

  it('never overwrites newer database data: a conflicting legacy document becomes a backup', async () => {
    const engine = freshEngine();
    // a database that already has records but lost its marker (e.g. written by a dev build)
    const first = openTab(engine, null);
    await first.store.saveClassic(record('db-1'), first.store.openTicket('classic', 'db-1'));
    first.db.close();
    await new Promise<void>((resolve) => {
      const req = engine.open('motion-eye-local', 1);
      req.onsuccess = () => {
        const tx = req.result.transaction('documents', 'readwrite');
        tx.objectStore('documents').delete(MIGRATION_KEY);
        tx.oncomplete = () => {
          req.result.close();
          resolve();
        };
      };
    });
    const legacy = legacyWith(['legacy-1']);
    const legacyRaw = legacy.getItem(STORAGE_KEY)!;
    await openTab(engine, legacy).store.readDocuments();
    const docs = await rawDocuments(engine);
    expect(payload(docs)!.records.map((r) => r.sessionId)).toEqual(['db-1']);
    const backups = [...docs.entries()].filter(([k]) => k.startsWith(CORRUPTED_BACKUP_PREFIX));
    expect(backups.map(([, v]) => v)).toEqual([legacyRaw]);
  });

  it('after Clear All, legacy data that is still present is never re-imported', async () => {
    const legacy = legacyWith(['a']);
    const engine = freshEngine();
    const stuck = Object.assign(Object.create(legacy) as FullMemoryStorage, {
      removeItem: () => undefined, // cleanup silently ineffective
    });
    stuck.data = legacy.data;
    const t = openTab(engine, stuck);
    await t.store.readDocuments();
    expect((await t.store.clearScopes(['classic', 'practice'])).ok).toBe(true);
    t.db.close();
    const again = openTab(engine, legacy);
    const r = await again.store.readDocuments();
    expect(r.ok && r.docs.get(STORAGE_KEY)).toBeFalsy();
    expect(payload(await rawDocuments(engine))).toBeNull();
  });

  it('IndexedDB unavailable: legacy data is neither read into nor removed from anywhere', async () => {
    const legacy = legacyWith(['a']);
    const snapshot = new Map(legacy.data);
    const db = createAppLocalDb({ getIndexedDB: () => null, getLegacyStorage: () => legacy });
    expect(await db.read(() => 1)).toMatchObject({ ok: false, error: 'unsupported' });
    expect(legacy.data).toEqual(snapshot);
  });
});
