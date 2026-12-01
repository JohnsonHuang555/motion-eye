/**
 * Cross-tab storage coordination (Phase 2D-1, TD-01).
 *
 * Every read-validate-modify-write of Motion Eye's localStorage data (Classic save incl. recovery,
 * practice save, data clearing, settings merge, export snapshot) runs as ONE synchronous critical
 * section inside an exclusive Web Lock named {@link STORAGE_LOCK_NAME}, shared by every tab of the
 * origin. Before it runs, the tab waits until its localStorage view has caught up with every earlier
 * write (write-sequence.ts — a lock alone does not guarantee freshness across processes). Because the
 * critical section itself is synchronous it can never await another lock: no nested locks, no
 * deadlock. A request that is not granted within `timeoutMs` is aborted and reported
 * (`lock-timeout`) — nothing is written and success is never claimed.
 *
 * Degradation: where `navigator.locks` does not exist (insecure context such as a plain-http LAN
 * address, or an old browser) the critical section runs directly. Within one tab that is still atomic
 * (JavaScript is single-threaded), but two tabs are NOT coordinated — the residual TD-01 risk for
 * those environments (`coordinated: false`, documented in LOCAL_DATA_SPEC §8).
 */

import type { StorageLike } from './local-storage-repository';
import { createWriteSequence, type WriteSequence } from './write-sequence';

export const STORAGE_LOCK_NAME = 'motion-eye:storage';
export const LOCK_TIMEOUT_MS = 5000;

/** The subset of the Web Locks API we use (injectable for tests). */
export interface LockManagerLike {
  request(
    name: string,
    options: { mode: 'exclusive'; signal: AbortSignal },
    callback: () => unknown,
  ): Promise<unknown>;
}

export type LockError = 'lock-timeout' | 'lock-failed';
export type LockOutcome<T> =
  | { readonly ok: true; readonly value: T; readonly coordinated: boolean }
  | { readonly ok: false; readonly error: LockError };

export interface StorageLock {
  /** Runs `critical` (synchronous) under the cross-tab lock. Never rejects. */
  run<T>(critical: () => T): Promise<LockOutcome<T>>;
  /** Whether cross-tab coordination is available in this environment. */
  readonly supported: boolean;
}

export function browserLockManager(): LockManagerLike | null {
  try {
    const locks = (globalThis as { navigator?: { locks?: LockManagerLike } }).navigator?.locks;
    return locks && typeof locks.request === 'function' ? locks : null;
  } catch {
    return null;
  }
}

export function createStorageLock(
  options: {
    getLocks?: () => LockManagerLike | null;
    timeoutMs?: number;
    name?: string;
    /** Cross-tab visibility (see write-sequence.ts); `null` = lock only. */
    sequence?: WriteSequence | null;
    getStorage?: () => StorageLike | null;
  } = {},
): StorageLock {
  const getLocks = options.getLocks ?? browserLockManager;
  const sequence = options.sequence === undefined ? createWriteSequence() : options.sequence;
  const getStorage =
    options.getStorage ??
    (() => {
      try {
        return typeof window === 'undefined' ? null : window.localStorage;
      } catch {
        return null;
      }
    });
  const timeoutMs = options.timeoutMs ?? LOCK_TIMEOUT_MS;
  const name = options.name ?? STORAGE_LOCK_NAME;
  return {
    get supported() {
      return getLocks() !== null;
    },
    async run<T>(critical: () => T): Promise<LockOutcome<T>> {
      const locks = getLocks();
      if (!locks) {
        try {
          return { ok: true, value: critical(), coordinated: false };
        } catch {
          return { ok: false, error: 'lock-failed' };
        }
      }
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), timeoutMs);
      let granted = false;
      let value: T | undefined;
      try {
        await locks.request(name, { mode: 'exclusive', signal: abort.signal }, async () => {
          granted = true;
          clearTimeout(timer);
          const storage = getStorage();
          // Freshness: wait until this tab sees every earlier write made under the lock.
          const view = sequence ? await sequence.catchUp(storage) : { ok: true as const, seq: 0 };
          if (!view.ok) throw new Error('stale view');
          value = critical(); // synchronous read-modify-write
          if (sequence) {
            sequence.markWritten(storage, view.seq + 1);
            await sequence.commit(view.seq + 1);
          }
        });
        return { ok: true, value: value as T, coordinated: true };
      } catch {
        clearTimeout(timer);
        return { ok: false, error: granted ? 'lock-failed' : 'lock-timeout' };
      }
    },
  };
}

let shared: StorageLock | null = null;
/** The lock used by the app (one per page). */
export function appStorageLock(): StorageLock {
  shared ??= createStorageLock();
  return shared;
}
