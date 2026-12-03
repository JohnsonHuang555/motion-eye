/**
 * Cross-tab VISIBILITY for localStorage (Phase 2D-1, TD-01).
 *
 * The Web Lock gives mutual exclusion, but not freshness: browsers keep a per-process copy of
 * localStorage and deliver another tab's writes to it asynchronously. A tab that gets the lock right
 * after another tab released it can still read the old payload and overwrite the newer one (measured
 * in E2E C-0b: back-to-back saves under the bare lock lose runs in Chromium).
 *
 * Fix: a write sequence number.
 *   - authoritative copy: IndexedDB (`motion-eye-coordination` / `seq` / `storage`) — IndexedDB is
 *     transactional and consistent across tabs; it holds ONE number, no player data;
 *   - mirror: localStorage `motion-eye:write-seq`, written in the same synchronous critical section as
 *     the data, after it.
 * Inside the lock a tab reads the authoritative number and waits until its localStorage mirror has
 * reached it — localStorage changes of one tab arrive in order, so the data written before that mirror
 * value is then visible too. Only then the read-modify-write runs; afterwards both copies are bumped.
 *
 * Degradation: without IndexedDB (blocked, private modes of some browsers) the lock still serialises
 * writers but a stale view remains possible (documented residual risk). A mirror that never catches up
 * within `SYNC_TIMEOUT_MS` fails the operation (nothing written, never claimed as saved). A missing
 * mirror key (removed by hand) is treated as "unknown, proceed" and re-synchronised.
 */
import type { StorageLike } from './local-storage-repository';

export const WRITE_SEQ_KEY = 'motion-eye:write-seq';
export const SYNC_TIMEOUT_MS = 2000;
const DB_NAME = 'motion-eye-coordination';
const STORE = 'seq';
const ID = 'storage';

type IdbFactory = Pick<IDBFactory, 'open'>;

export interface WriteSequence {
  /** Waits until this tab sees every write made under the lock; returns the authoritative number. */
  catchUp(storage: StorageLike | null): Promise<{ ok: true; seq: number } | { ok: false }>;
  /** Records that a write happened (mirror first — inside the critical section, sync). */
  markWritten(storage: StorageLike | null, seq: number): void;
  /** Persists the new authoritative number (after the critical section). */
  commit(seq: number): Promise<void>;
}

const readMirror = (s: StorageLike | null): number | null => {
  try {
    const raw = s?.getItem(WRITE_SEQ_KEY);
    if (raw === null || raw === undefined) return null;
    const n = Number(raw);
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createWriteSequence(
  options: { getIdb?: () => IdbFactory | null; timeoutMs?: number } = {},
): WriteSequence {
  const getIdb =
    options.getIdb ??
    (() => {
      try {
        return (globalThis as { indexedDB?: IdbFactory }).indexedDB ?? null;
      } catch {
        return null;
      }
    });
  const timeoutMs = options.timeoutMs ?? SYNC_TIMEOUT_MS;
  let db: Promise<IDBDatabase | null> | null = null;

  const open = (): Promise<IDBDatabase | null> => {
    db ??= new Promise((resolve) => {
      const idb = getIdb();
      if (!idb) return resolve(null);
      try {
        const req = idb.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return db;
  };

  const tx = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void) =>
    open().then(
      (d) =>
        new Promise<T | undefined>((resolve) => {
          if (!d) return resolve(undefined);
          try {
            const t = d.transaction(STORE, mode);
            const req = fn(t.objectStore(STORE));
            t.oncomplete = () => resolve(req ? req.result : undefined);
            t.onerror = () => resolve(undefined);
            t.onabort = () => resolve(undefined);
          } catch {
            resolve(undefined);
          }
        }),
    );

  return {
    async catchUp(storage) {
      const stored = await tx<unknown>('readonly', (s) => s.get(ID));
      const authoritative = typeof stored === 'number' ? stored : null;
      const mirror = readMirror(storage);
      if (authoritative === null) return { ok: true, seq: mirror ?? 0 }; // no IndexedDB: lock only
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        const m = readMirror(storage);
        if (m === null || m >= authoritative)
          return { ok: true, seq: Math.max(m ?? 0, authoritative) };
        if (Date.now() > deadline) return { ok: false };
        await sleep(5); // let the other tab's writes reach this tab's copy
      }
    },
    markWritten(storage, seq) {
      try {
        storage?.setItem(WRITE_SEQ_KEY, String(seq));
      } catch {
        /* the authoritative copy still advances; a later catch-up tolerates a lagging mirror */
      }
    },
    async commit(seq) {
      await tx('readwrite', (s) => {
        s.put(seq, ID);
      });
    },
  };
}
