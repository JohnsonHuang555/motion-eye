'use client';
/**
 * Test harness for multi-tab storage E2E (Phase 2D-1 review, ADR-001). Installs
 * `window.__meStorageHarness` with the REAL transactional store (tickets, saves, clears, snapshots) and
 * deliberate fault variants that run in a real browser engine:
 *   - `unsafeSlowSave`: read in one transaction, write in another (the pre-ADR read-modify-write
 *     pattern) — reproduces lost updates; the real save does both in ONE transaction;
 *   - `holdTransaction`: keeps a readwrite transaction busy (queues other tabs' writes → timeouts);
 *   - `saveAborted`: a real transaction aborted after its writes were issued (nothing may persist);
 *   - `saveWithoutIndexedDB`: the database unavailable (game data must not be written anywhere).
 * Only reachable through /dev/storage-harness in harness builds (compiled to a stub otherwise).
 */
import { useEffect, useState } from 'react';
import { clearLocalDataCoordinated, type DataScope } from '@/features/data/local-data';
import type { GameRecord } from '@/features/game/domain/types';
import { DEFAULT_PRACTICE_CONFIG } from '@/features/game/domain/practice';
import type { PracticeSummary } from '@/features/game/domain/practice-summary';
import type { EpochScope, SaveTicket } from '@/features/game/infrastructure/storage/data-epoch';
import { DOCUMENT_STORE, LOCAL_DB_NAME } from '@/features/game/infrastructure/storage/local-db';
import {
  createAppLocalDb,
  createGameDataStore,
} from '@/features/game/infrastructure/storage/local-db-repository';
import {
  createLocalStorageRepository,
  STORAGE_KEY,
  type StorageLike,
} from '@/features/game/infrastructure/storage/local-storage-repository';
import { createPracticeRepository } from '@/features/game/infrastructure/storage/practice-repository';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function harnessRecord(id: string, score = 100): GameRecord {
  const now = Date.now();
  return {
    sessionId: id,
    rulesetVersion: 'gbs-0.1',
    contentType: 'number',
    mode: 'classic',
    seed: 1,
    isDebug: false,
    finalScore: score,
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
    startedAt: now - 30_000,
    completedAt: now,
  };
}

function harnessSummary(id: string): PracticeSummary {
  const now = Date.now();
  return {
    version: 1,
    id,
    startedAt: now - 60_000,
    completedAt: now,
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
  };
}

/** Opens the real database directly (raw API) for the fault variants. */
function rawDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(LOCAL_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(DOCUMENT_STORE))
        req.result.createObjectStore(DOCUMENT_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new Error('open failed'));
  });
}

/** Pre-ADR pattern: read in one transaction, wait, write in ANOTHER transaction (lost updates). */
async function unsafeSlowSave(id: string, delayMs: number): Promise<string> {
  const store = createGameDataStore();
  const r = await store.readDocuments();
  if (!r.ok) return 'unavailable';
  await sleep(delayMs);
  const mem = new Map(r.docs);
  const view: StorageLike = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => void mem.set(k, v),
  };
  const outcome = createLocalStorageRepository({ getStorage: () => view }).save(harnessRecord(id));
  const db = await rawDb();
  await new Promise<void>((resolve) => {
    const tx = db.transaction(DOCUMENT_STORE, 'readwrite');
    tx.objectStore(DOCUMENT_STORE).put(mem.get(STORAGE_KEY)!, STORAGE_KEY);
    tx.oncomplete = () => resolve();
    tx.onabort = () => resolve();
  });
  db.close();
  return outcome.status;
}

/** Keeps one readwrite transaction alive for `ms` (other readwrite transactions queue behind it). */
async function holdTransaction(ms: number): Promise<string> {
  const db = await rawDb();
  return new Promise((resolve) => {
    const tx = db.transaction(DOCUMENT_STORE, 'readwrite');
    const store = tx.objectStore(DOCUMENT_STORE);
    const until = performance.now() + ms;
    const spin = () => {
      const g = store.get('motion-eye:harness-hold');
      g.onsuccess = () => {
        if (performance.now() < until) spin();
      };
    };
    spin();
    tx.oncomplete = () => {
      db.close();
      resolve('released');
    };
    tx.onabort = () => {
      db.close();
      resolve('aborted');
    };
  });
}

/**
 * A factory whose readwrite transactions are aborted right after a write request SUCCEEDED — the
 * "request success, transaction aborted" case: nothing of that transaction may persist.
 */
function abortingFactory(): IDBFactory {
  const real = indexedDB;
  const factory = Object.create(real) as IDBFactory;
  factory.open = (name: string, version?: number) => {
    const req = real.open(name, version);
    req.addEventListener('success', () => {
      const db = req.result;
      const original = db.transaction.bind(db);
      db.transaction = ((names: string | string[], mode?: IDBTransactionMode) => {
        const tx = original(names, mode);
        if (mode !== 'readwrite') return tx;
        const objectStore = tx.objectStore.bind(tx);
        tx.objectStore = (n: string) => {
          const store = objectStore(n);
          for (const m of ['put', 'add', 'delete'] as const) {
            const fn = (store[m] as (...a: unknown[]) => IDBRequest).bind(store);
            (store as unknown as Record<string, unknown>)[m] = (...args: unknown[]) => {
              const r = fn(...args);
              r.addEventListener('success', () => {
                try {
                  tx.abort();
                } catch {
                  /* already finished */
                }
              });
              return r;
            };
          }
          return store;
        };
        return tx;
      }) as typeof db.transaction;
    });
    return req;
  };
  return factory;
}

let timed: { store: ReturnType<typeof createGameDataStore>; ticket: SaveTicket | null } | null =
  null;

function install() {
  const store = () => createGameDataStore();
  const ticket = (scope: EpochScope, id: string) => store().openTicket(scope, id);
  const api = {
    indexedDBSupported: () => typeof indexedDB !== 'undefined',
    openTicket: (id: string) => ticket('classic', id),
    openPracticeTicket: (id: string) => ticket('practice', id),
    /** Real save; without a ticket argument a fresh ticket is taken first (a run that starts now). */
    saveClassic: async (id: string, t?: SaveTicket | null, score?: number) =>
      (
        await store().saveClassic(
          harnessRecord(id, score),
          t === undefined ? ticket('classic', id) : t,
        )
      ).status,
    saveClassicOutcome: (id: string, t?: SaveTicket | null) =>
      store().saveClassic(harnessRecord(id), t === undefined ? ticket('classic', id) : t),
    savePractice: async (id: string, t?: SaveTicket | null) =>
      (await store().savePractice(harnessSummary(id), t === undefined ? ticket('practice', id) : t))
        .status,
    /** Opens a tab with a short transaction timeout and takes the run's ticket (before any hold). */
    prepareTimedSave: async (id: string, txTimeoutMs: number) => {
      const s = createGameDataStore({ db: createAppLocalDb({ txTimeoutMs }) });
      timed = { store: s, ticket: await s.openTicket('classic', id) };
      return timed.ticket !== null;
    },
    runTimedSave: (id: string) =>
      timed ? timed.store.saveClassic(harnessRecord(id), timed.ticket) : null,
    saveAborted: (id: string) => {
      const s = createGameDataStore({
        db: createAppLocalDb({ getIndexedDB: () => abortingFactory() }),
      });
      return s.saveClassic(harnessRecord(id), ticket('classic', id));
    },
    saveWithoutIndexedDB: (id: string) => {
      const s = createGameDataStore({ db: createAppLocalDb({ getIndexedDB: () => null }) });
      return s.saveClassic(harnessRecord(id), s.openTicket('classic', id));
    },
    clear: (scopes: DataScope[]) => clearLocalDataCoordinated(scopes),
    snapshot: async () => {
      const r = await store().readDocuments();
      const docs = r.ok ? r.docs : new Map<string, string>();
      const view: StorageLike = { getItem: (k) => docs.get(k) ?? null, setItem: () => undefined };
      const snap = createLocalStorageRepository({ getStorage: () => view }).snapshot();
      return {
        ok: r.ok,
        sessionIds: snap.records.map((x) => x.sessionId),
        lifetimeStats: snap.lifetimeStats,
        bests: snap.rulesetBests,
        health: snap.health,
        epoch: docs.get('motion-eye:data-epoch') ?? null,
        backups: [...docs.keys()].filter((k) => k.startsWith(`${STORAGE_KEY}:corrupted:`)).length,
        practiceCount: createPracticeRepository({ getStorage: () => view }).list().value.length,
      };
    },
    /** Damages the stored ledger (as an old bug / manual edit would) — the next save recovers it. */
    damageRecoveryNote: async () => {
      const db = await rawDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(DOCUMENT_STORE, 'readwrite');
        const store = tx.objectStore(DOCUMENT_STORE);
        const g = store.get(STORAGE_KEY);
        g.onsuccess = () => {
          const p = JSON.parse(g.result as string);
          store.put(JSON.stringify({ ...p, recentSessionIds: 'damaged' }), STORAGE_KEY);
        };
        tx.oncomplete = () => resolve();
      });
      db.close();
    },
    unsafeSlowSave,
    holdTransaction,
  };
  (window as unknown as { __meStorageHarness: typeof api }).__meStorageHarness = api;
}

export function StorageHarness() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    install();
    setReady(true); // eslint-disable-line react-hooks/set-state-in-effect -- harness only
  }, []);
  return (
    <main data-testid="storage-harness" data-ready={ready} className="p-6 font-mono text-sm">
      storage harness {ready ? 'ready' : '…'}
    </main>
  );
}
