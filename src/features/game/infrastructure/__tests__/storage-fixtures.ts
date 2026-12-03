/**
 * Shared fixtures for the transactional storage tests (Phase 2D-1 review, ADR-001).
 *
 * The IndexedDB engine here is fake-indexeddb — a spec implementation used for deterministic fault
 * injection. It is NOT evidence about real browsers; Chromium / Firefox / WebKit are exercised by
 * tests/e2e/concurrency.spec.ts and tests/smoke/data-integrity.spec.ts.
 */
import { IDBFactory as FakeIDBFactory } from 'fake-indexeddb';
import { DEFAULT_PRACTICE_CONFIG } from '../../domain/practice';
import type { PracticeSummary } from '../../domain/practice-summary';
import type { GameRecord } from '../../domain/types';
import { DOCUMENT_STORE, LOCAL_DB_NAME } from '../storage/local-db';
import type { RecordSchemaV2 } from '../storage/local-storage-repository';
import { STORAGE_KEY } from '../storage/local-storage-repository';

export const record = (sessionId: string, o: Partial<GameRecord> = {}): GameRecord => ({
  sessionId,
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
  ...o,
});

export const summary = (id: string): PracticeSummary => ({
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

/** A fresh, empty engine (one "browser profile"); several LocalDb connections on it = several tabs. */
export const freshEngine = (): IDBFactory => new FakeIDBFactory() as unknown as IDBFactory;

export interface Faults {
  /** The open request fails (onerror). */
  openError?: boolean;
  /** The open request is blocked and never succeeds. */
  openBlocked?: boolean;
  /** The read requests of a transaction fail. */
  readError?: boolean;
  /** A write request fails asynchronously (ConstraintError → the transaction aborts). */
  writeError?: boolean;
  /** A write request throws synchronously (e.g. QuotaExceededError). */
  writeThrow?: DOMException;
  /** The transaction is aborted right after a write request SUCCEEDED. */
  abortAfterWriteSuccess?: boolean;
  /** `abort()` throws (the transaction may already be committing). */
  abortThrows?: boolean;
}

/** Wraps an engine and injects faults into readwrite / readonly transactions of the game database. */
export function faultyEngine(base: IDBFactory, faults: Faults): IDBFactory {
  const factory = Object.create(base) as IDBFactory;
  factory.deleteDatabase = (n: string) => base.deleteDatabase(n);
  factory.open = (name: string, version?: number) => {
    if (faults.openError || faults.openBlocked) {
      const req = {} as IDBOpenDBRequest & Record<string, unknown>;
      setTimeout(() => {
        if (faults.openError) (req.onerror as (() => void) | null)?.();
        else (req.onblocked as (() => void) | null)?.();
      }, 0);
      return req;
    }
    const req = base.open(name, version);
    req.addEventListener('success', () => {
      const db = req.result;
      const original = db.transaction.bind(db);
      db.transaction = ((names: string | string[], mode?: IDBTransactionMode) => {
        const tx = original(names, mode);
        if (faults.abortThrows) {
          tx.abort = () => {
            throw new DOMException('finished', 'InvalidStateError');
          };
        }
        const objectStore = tx.objectStore.bind(tx);
        tx.objectStore = (n: string) => {
          const store = objectStore(n);
          if (faults.readError) {
            store.getAll = (() => {
              if (mode !== 'readwrite') throw new DOMException('read failed', 'UnknownError');
              store.put('x', 'motion-eye:fault');
              return store.add('x', 'motion-eye:fault'); // ConstraintError → tx error
            }) as typeof store.getAll;
          }
          const put = store.put.bind(store);
          const add = store.add.bind(store);
          const wrap = (fn: (v: unknown, k?: IDBValidKey) => IDBRequest) =>
            ((v: unknown, k?: IDBValidKey) => {
              if (faults.writeThrow) throw faults.writeThrow;
              if (faults.writeError) {
                put(v, k);
                return add(v, k);
              }
              const r = fn(v, k);
              if (faults.abortAfterWriteSuccess)
                r.addEventListener('success', () => {
                  try {
                    IDBTransactionAbort.call(tx);
                  } catch {
                    /* */
                  }
                });
              return r;
            }) as IDBObjectStore['put'];
          const IDBTransactionAbort = Object.getPrototypeOf(tx).abort as () => void;
          store.put = wrap(put);
          store.add = wrap(add) as IDBObjectStore['add'];
          return store;
        };
        return tx;
      }) as typeof db.transaction;
    });
    return req;
  };
  return factory;
}

/** Raw access (no app code): every document of the engine's game database. */
export function rawDocuments(engine: IDBFactory): Promise<Map<string, string>> {
  return new Promise((resolve, reject) => {
    const req = engine.open(LOCAL_DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(DOCUMENT_STORE);
    req.onerror = () => reject(new Error('open failed'));
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(DOCUMENT_STORE, 'readonly');
      const store = tx.objectStore(DOCUMENT_STORE);
      const k = store.getAllKeys();
      const v = store.getAll();
      tx.oncomplete = () => {
        db.close();
        resolve(new Map((k.result as string[]).map((key, i) => [key, v.result[i] as string])));
      };
    };
  });
}

/** Keeps one readwrite transaction on the game database busy until the returned release() is called. */
export async function holdWriteTransaction(engine: IDBFactory): Promise<() => Promise<void>> {
  const db = await new Promise<IDBDatabase>((resolve) => {
    const req = engine.open(LOCAL_DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(DOCUMENT_STORE);
    req.onsuccess = () => resolve(req.result);
  });
  const tx = db.transaction(DOCUMENT_STORE, 'readwrite');
  const store = tx.objectStore(DOCUMENT_STORE);
  let held = true;
  const spin = () => {
    store.get('motion-eye:hold').onsuccess = () => {
      if (held) spin(); // a new request before this one settles keeps the transaction active
    };
  };
  spin();
  const done = new Promise<void>((r) => (tx.oncomplete = () => r()));
  return async () => {
    held = false;
    await done;
    db.close();
  };
}

export const payload = (docs: ReadonlyMap<string, string>): RecordSchemaV2 | null => {
  const raw = docs.get(STORAGE_KEY);
  return raw ? (JSON.parse(raw) as RecordSchemaV2) : null;
};
