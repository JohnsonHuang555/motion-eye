/**
 * Transactional local game data store (Phase 2D-1 review, ADR-001 Option B).
 *
 * IndexedDB database `motion-eye-local` is the ONLY authoritative store of official local game data.
 * One object store holds whole documents keyed by the former localStorage key names
 * (`motion-eye:records` = the Schema V2 payload, `motion-eye:practice:history`, the data epochs,
 * recovery / quarantine backups, the migration marker). Values are the same JSON strings as before, so
 * the existing validation / recovery code runs unchanged on an in-memory view.
 *
 *   read(fn)    one readonly transaction: every document is read, `fn` runs on that consistent view.
 *   mutate(fn)  one readwrite transaction: read every document → `fn` stages changes on an in-memory
 *               view (synchronously) → changed keys are written in the SAME transaction → success is
 *               reported only after the transaction's `complete` event. Abort / error ⇒ nothing written.
 *
 * IndexedDB serialises readwrite transactions with overlapping scope across tabs, and every
 * transaction sees the last committed state — no lock, sequence number or polling is needed.
 *
 * Lifecycle and bounds: opening (with upgrade + one-time migration) is bounded by `openTimeoutMs`; a
 * transaction by `txTimeoutMs`. On a transaction timeout `abort()` is called: if it succeeds nothing was
 * written (`timeout`); if the transaction can no longer be aborted it may already be committing — the
 * result is then `uncertain` (never "not written") unless `complete` / `abort` arrives within the grace
 * period. Late events after a result was reported are ignored. A later transaction is still ordered after
 * the earlier one by the browser, so a timed-out operation can never race a newer one.
 */
import type { StorageLike } from './local-storage-repository';
import { createBackupKey, defaultBackupId, type IdGenerator } from './backup-key';

export const LOCAL_DB_NAME = 'motion-eye-local';
/** IndexedDB database version — independent of the record schema (V2) and the ruleset version. */
export const LOCAL_DB_VERSION = 1;
export const DOCUMENT_STORE = 'documents';
export const MIGRATION_KEY = 'motion-eye:migration';
export const OPEN_TIMEOUT_MS = 5000;
export const TX_TIMEOUT_MS = 5000;
const UNCERTAIN_GRACE_MS = 1000;
/** Obsolete Phase 2D-1 coordination database (removed after migration). */
export const OBSOLETE_COORDINATION_DB = 'motion-eye-coordination';

export type DbFailure =
  | 'unsupported'
  | 'open-failed'
  | 'open-blocked'
  | 'open-timeout'
  | 'migration-failed'
  | 'read-failed'
  | 'tx-failed'
  | 'tx-aborted'
  | 'quota-exceeded'
  | 'timeout'
  | 'uncertain';

export type DbPhase =
  'opening' | 'migrating' | 'waiting' | 'reading' | 'writing' | 'committing' | 'completed';

export type DbResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: DbFailure; readonly phase: DbPhase };

/** Legacy localStorage (read during migration, cleaned up afterwards). */
export type LegacyStorage = StorageLike & Pick<Storage, 'removeItem' | 'key' | 'length'>;

export interface LocalDbOptions {
  readonly getIndexedDB?: () => IDBFactory | null;
  readonly getLegacyStorage?: () => LegacyStorage | null;
  /** Keys (exact) and prefixes of legacy localStorage documents to import once. */
  readonly legacyKeys?: { readonly exact: readonly string[]; readonly prefixes: readonly string[] };
  /** Legacy keys that are only removed after migration (obsolete coordination markers). */
  readonly obsoleteLegacyKeys?: readonly string[];
  /** Converts a legacy document while importing (e.g. the v1 data epoch); identity by default. */
  readonly convertLegacy?: (key: string, raw: string) => string;
  /** Where a legacy document goes if the database already holds that key (never overwritten). */
  readonly conflictPrefixFor?: (key: string) => string | null;
  readonly openTimeoutMs?: number;
  readonly txTimeoutMs?: number;
  readonly now?: () => number;
  readonly randomId?: IdGenerator;
}

/** In-memory view of the documents of one transaction; records which keys changed. */
export class DocumentView implements StorageLike {
  private readonly values: Map<string, string>;
  readonly changed = new Map<string, string | null>();
  readonly created = new Set<string>();
  constructor(initial: ReadonlyMap<string, string>) {
    this.values = new Map(initial);
  }
  getItem(k: string): string | null {
    return this.values.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    if (!this.values.has(k) && !this.changed.has(k)) this.created.add(k);
    this.values.set(k, String(v));
    this.changed.set(k, String(v));
  }
  removeItem(k: string): void {
    if (!this.values.has(k)) return;
    this.values.delete(k);
    this.changed.set(k, null);
    this.created.delete(k);
  }
  key(i: number): string | null {
    return [...this.values.keys()][i] ?? null;
  }
  get length(): number {
    return this.values.size;
  }
  keys(): string[] {
    return [...this.values.keys()];
  }
}

export interface Mutation<T> {
  readonly value: T;
  /** `false` = discard every staged change (the transaction is aborted, nothing written). */
  readonly commit: boolean;
}

export interface LocalDb {
  read<T>(fn: (view: DocumentView) => T): Promise<DbResult<T>>;
  mutate<T>(fn: (view: DocumentView) => Mutation<T>): Promise<DbResult<T>>;
  /** Closes the connection (tests / versionchange). */
  close(): void;
}

const fail = <T>(error: DbFailure, phase: DbPhase): DbResult<T> => ({ ok: false, error, phase });

const classify = (e: DOMException | null | undefined, fallback: DbFailure): DbFailure =>
  e?.name === 'QuotaExceededError' ? 'quota-exceeded' : fallback;

export function createLocalDb(options: LocalDbOptions = {}): LocalDb {
  const getIdb =
    options.getIndexedDB ??
    (() => {
      try {
        return (globalThis as { indexedDB?: IDBFactory }).indexedDB ?? null;
      } catch {
        return null;
      }
    });
  const openTimeoutMs = options.openTimeoutMs ?? OPEN_TIMEOUT_MS;
  const txTimeoutMs = options.txTimeoutMs ?? TX_TIMEOUT_MS;
  const now = options.now ?? (() => Date.now());
  const randomId = options.randomId ?? defaultBackupId;
  let connection: Promise<DbResult<IDBDatabase>> | null = null;
  let current: IDBDatabase | null = null;

  const reset = (db: IDBDatabase | null) => {
    if (db && current === db) current = null;
    if (db === null || current === null) connection = null;
  };

  /** Opens (and upgrades) the database within the open timeout. */
  const openRaw = (): Promise<DbResult<IDBDatabase>> =>
    new Promise((resolve) => {
      let idb: IDBFactory | null;
      try {
        idb = getIdb();
      } catch {
        idb = null;
      }
      if (!idb) return resolve(fail('unsupported', 'opening'));
      let settled = false;
      let blocked = false;
      // Declared before `finish`: a synchronous failure below must not hit the timer's TDZ.
      const timer: { id?: ReturnType<typeof setTimeout> } = {};
      const finish = (r: DbResult<IDBDatabase>) => {
        if (settled) {
          if (r.ok) r.value.close(); // late success after a timeout: never used
          return;
        }
        settled = true;
        clearTimeout(timer.id);
        resolve(r);
      };
      timer.id = setTimeout(
        () => finish(fail(blocked ? 'open-blocked' : 'open-timeout', 'opening')),
        openTimeoutMs,
      );
      try {
        const req = idb.open(LOCAL_DB_NAME, LOCAL_DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(DOCUMENT_STORE)) db.createObjectStore(DOCUMENT_STORE);
        };
        req.onblocked = () => {
          blocked = true;
        };
        req.onsuccess = () => finish({ ok: true, value: req.result });
        req.onerror = () => finish(fail('open-failed', 'opening'));
      } catch {
        finish(fail('open-failed', 'opening'));
      }
    });

  /** Runs one transaction; see the file header for the result rules. */
  const transact = <T>(
    db: IDBDatabase,
    mode: IDBTransactionMode,
    fn: (view: DocumentView) => Mutation<T>,
  ): Promise<DbResult<T>> =>
    new Promise((resolve) => {
      let phase: DbPhase = 'waiting';
      let settled = false;
      let abortedByTimeout = false;
      let value: T | undefined;
      let grace: ReturnType<typeof setTimeout> | undefined;
      // Declared before `finish`: `db.transaction()` can throw synchronously (closing connection).
      const timer: { id?: ReturnType<typeof setTimeout> } = {};
      const finish = (r: DbResult<T>) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer.id);
        if (grace) clearTimeout(grace);
        resolve(r);
      };
      let tx: IDBTransaction;
      try {
        tx = db.transaction(DOCUMENT_STORE, mode);
      } catch {
        // e.g. the connection is closing after a versionchange
        reset(db);
        return finish(fail('tx-failed', phase));
      }
      timer.id = setTimeout(() => {
        try {
          tx.abort();
          abortedByTimeout = true; // onabort reports `timeout`
        } catch {
          // Already finishing / committing: the outcome is not known yet.
          grace = setTimeout(() => finish(fail('uncertain', phase)), UNCERTAIN_GRACE_MS);
        }
      }, txTimeoutMs);
      // The failing request's cause (the transaction then aborts — the default action of an
      // unhandled request error; never prevented, so a failed write can never be committed).
      let cause: DbFailure | null = null;
      tx.oncomplete = () => {
        phase = 'completed';
        finish({ ok: true, value: value as T });
      };
      // Success is ONLY `complete`: a request's onsuccess followed by an abort is a failure.
      tx.onabort = () =>
        finish(
          fail(abortedByTimeout ? 'timeout' : (cause ?? classify(tx.error, 'tx-aborted')), phase),
        );
      tx.onerror = (e) => {
        const err = (e.target as IDBRequest | null)?.error ?? tx.error;
        cause ??= classify(err, phase === 'reading' ? 'read-failed' : 'tx-failed');
      };
      try {
        const store = tx.objectStore(DOCUMENT_STORE);
        phase = 'reading';
        const keysReq = store.getAllKeys();
        const valuesReq = store.getAll();
        valuesReq.onsuccess = () => {
          const keys = keysReq.result as IDBValidKey[];
          const values = valuesReq.result as unknown[];
          const docs = new Map<string, string>();
          keys.forEach((k, i) => {
            if (typeof k === 'string' && typeof values[i] === 'string') docs.set(k, values[i]);
          });
          const view = new DocumentView(docs);
          let mutation: Mutation<T>;
          try {
            mutation = fn(view);
          } catch {
            try {
              tx.abort();
            } catch {
              /* */
            }
            return finish(fail('tx-failed', phase));
          }
          value = mutation.value;
          if (mode === 'readonly') return; // complete follows
          if (!mutation.commit) {
            // Discard every staged change: abort (nothing written). An intentional discard is the
            // operation's answer (e.g. "duplicate", "cleared"), not a storage failure.
            try {
              tx.abort();
            } catch {
              /* */
            }
            return finish({ ok: true, value: mutation.value });
          }
          if (view.changed.size === 0) return; // nothing to write; `complete` follows
          phase = 'writing';
          try {
            for (const [k, v] of view.changed) {
              if (v === null) store.delete(k);
              else if (view.created.has(k))
                store.add(v, k); // new keys (backups) never overwrite
              else store.put(v, k);
            }
          } catch (e) {
            try {
              tx.abort(); // nothing of this transaction is written
            } catch {
              /* */
            }
            return finish(fail(classify(e as DOMException, 'tx-failed'), phase));
          }
          // Auto-commit once the writes settle; `complete` (and only `complete`) reports success.
          phase = 'committing';
        };
      } catch {
        try {
          tx.abort();
        } catch {
          /* */
        }
        finish(fail(phase === 'reading' ? 'read-failed' : 'tx-failed', phase));
      }
    });

  /** One-time import of legacy localStorage documents (see docs/INDEXEDDB_MIGRATION.md). */
  const migrate = async (db: IDBDatabase): Promise<DbResult<readonly string[]>> => {
    const legacy = options.legacyKeys;
    if (!legacy) return { ok: true, value: [] };
    let storage: LegacyStorage | null = null;
    try {
      storage = options.getLegacyStorage ? options.getLegacyStorage() : null;
    } catch {
      storage = null;
    }
    const imported: string[] = [];
    const r = await transact<'already' | 'migrated'>(db, 'readwrite', (view) => {
      if (view.getItem(MIGRATION_KEY) !== null) return { value: 'already', commit: false };
      // Read every legacy key now. A read failure aborts: unknown legacy data is never "empty".
      const found: [string, string][] = [];
      if (storage) {
        const all: string[] = [];
        for (let i = 0; i < storage.length; i++) {
          const k = storage.key(i);
          if (k !== null) all.push(k);
        }
        for (const k of all) {
          const owned = legacy.exact.includes(k) || legacy.prefixes.some((p) => k.startsWith(p));
          if (!owned) continue;
          const raw = storage.getItem(k);
          if (raw !== null) found.push([k, raw]);
        }
      }
      for (const [k, raw] of found) {
        const value = options.convertLegacy ? options.convertLegacy(k, raw) : raw;
        if (view.getItem(k) === null) view.setItem(k, value);
        else {
          // Never overwrite a newer database document with legacy data: keep it as a backup.
          const prefix = options.conflictPrefixFor?.(k) ?? null;
          if (prefix) {
            const key = createBackupKey(prefix, now(), randomId, (x) => view.getItem(x) !== null);
            if (key === null) throw new Error('no backup key');
            view.setItem(key, raw);
          }
        }
        imported.push(k);
      }
      view.setItem(
        MIGRATION_KEY,
        JSON.stringify({ version: 1, at: now(), from: 'localStorage', keys: imported }),
      );
      return { value: 'migrated', commit: true };
    });
    if (!r.ok) return fail('migration-failed', 'migrating');
    if (r.value === 'already') return { ok: true, value: [] };
    // Verify (read back in a new transaction) before removing anything from localStorage.
    const check = await transact<boolean>(db, 'readonly', (view) => ({
      value: view.getItem(MIGRATION_KEY) !== null,
      commit: false,
    }));
    if (check.ok && check.value && storage) {
      for (const k of [...imported, ...(options.obsoleteLegacyKeys ?? [])]) {
        try {
          storage.removeItem(k);
        } catch {
          /* left as a read-only legacy copy; never imported again (marker) */
        }
      }
      try {
        getIdb()?.deleteDatabase(OBSOLETE_COORDINATION_DB);
      } catch {
        /* best effort */
      }
    }
    return { ok: true, value: imported };
  };

  const open = (): Promise<DbResult<IDBDatabase>> => {
    connection ??= (async () => {
      const opened = await openRaw();
      if (!opened.ok) {
        connection = null;
        return opened;
      }
      const db = opened.value;
      db.onversionchange = () => {
        db.close();
        reset(db);
      };
      (db as IDBDatabase & { onclose: (() => void) | null }).onclose = () => reset(db);
      const migrated = await migrate(db);
      if (!migrated.ok) {
        db.close();
        connection = null;
        return fail<IDBDatabase>('migration-failed', 'migrating');
      }
      current = db;
      return { ok: true, value: db };
    })();
    return connection;
  };

  const run = async <T>(
    mode: IDBTransactionMode,
    fn: (view: DocumentView) => Mutation<T>,
  ): Promise<DbResult<T>> => {
    const db = await open();
    if (!db.ok) return fail(db.error, db.phase);
    return transact(db.value, mode, fn);
  };

  return {
    read: (fn) => run('readonly', (view) => ({ value: fn(view), commit: false })),
    mutate: (fn) => run('readwrite', fn),
    close() {
      current?.close();
      current = null;
      connection = null;
    },
  };
}
