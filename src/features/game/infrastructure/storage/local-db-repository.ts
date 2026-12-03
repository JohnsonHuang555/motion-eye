/**
 * Game data repository on the transactional store (Phase 2D-1 review, ADR-001 Option B).
 *
 * Every official mutation is ONE readwrite transaction:
 *   save   ticket check (scope token) → read / validate / recover the payload → add the record,
 *          lifetime stats, ruleset best and ledger entry (+ verified backup if recovering) → commit
 *   clear  replace the scope token → delete every document of the scope (payload, backups) → commit
 * Either everything commits or nothing does. Success (`saved`, cleared) is reported only after the
 * transaction completed. The validation / recovery code is the unchanged Schema V2 repository, run on
 * the transaction's in-memory view of the documents.
 *
 * There is no second writable source: localStorage only holds legacy copies until the one-time
 * migration (docs/INDEXEDDB_MIGRATION.md) and UI preferences.
 */
import type { PracticeSummary } from '../../domain/practice-summary';
import type { GameRecord, SaveOutcome, StorageErrorKind } from '../../domain/types';
import { notifyDataChanged } from '@/features/data/data-events';
import { defaultBackupId, type IdGenerator } from './backup-key';
import {
  convertLegacyEpochs,
  DATA_EPOCH_KEY,
  type EpochScope,
  isSaveTicket,
  readEpochs,
  rotateEpochs,
  type SaveTicket,
} from './data-epoch';
import { createLocalDb, type DbFailure, type LegacyStorage, type LocalDb } from './local-db';
import {
  CORRUPTED_BACKUP_PREFIX,
  createLocalStorageRepository,
  QUARANTINE_BACKUP_PREFIX,
  STORAGE_KEY,
} from './local-storage-repository';
import {
  createPracticeRepository,
  PRACTICE_HISTORY_BACKUP_PREFIX,
  PRACTICE_HISTORY_KEY,
} from './practice-repository';

/** Obsolete Phase 2D-1 coordination marker in localStorage (removed by the migration). */
export const LEGACY_WRITE_SEQ_KEY = 'motion-eye:write-seq';

/** Documents of each scope (exact keys and prefixes) — in the database AND as legacy localStorage keys. */
export const SCOPE_DOCUMENTS: Readonly<
  Record<EpochScope, { readonly exact: readonly string[]; readonly prefixes: readonly string[] }>
> = {
  classic: { exact: [STORAGE_KEY], prefixes: [CORRUPTED_BACKUP_PREFIX, QUARANTINE_BACKUP_PREFIX] },
  practice: { exact: [PRACTICE_HISTORY_KEY], prefixes: [PRACTICE_HISTORY_BACKUP_PREFIX] },
};

const owned = (key: string, scope: EpochScope) =>
  SCOPE_DOCUMENTS[scope].exact.includes(key) ||
  SCOPE_DOCUMENTS[scope].prefixes.some((p) => key.startsWith(p));

/** Maps a transaction failure to the save error shown to the player. */
export function toStorageError(e: DbFailure): StorageErrorKind {
  switch (e) {
    case 'timeout':
      return 'timeout';
    case 'uncertain':
      return 'uncertain';
    case 'quota-exceeded':
      return 'quota-exceeded';
    case 'tx-failed':
    case 'tx-aborted':
    case 'read-failed':
      return 'write-failed';
    default:
      return 'unavailable'; // unsupported, open failed / blocked / timeout, migration failed
  }
}

const defaultLegacyStorage = (): LegacyStorage | null => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

/** The app's database (one per page), with the legacy-localStorage migration configured. */
export function createAppLocalDb(
  options: {
    getIndexedDB?: () => IDBFactory | null;
    getLegacyStorage?: () => LegacyStorage | null;
    openTimeoutMs?: number;
    txTimeoutMs?: number;
  } = {},
): LocalDb {
  return createLocalDb({
    ...options,
    getLegacyStorage: options.getLegacyStorage ?? defaultLegacyStorage,
    legacyKeys: {
      exact: [STORAGE_KEY, PRACTICE_HISTORY_KEY, DATA_EPOCH_KEY],
      prefixes: [CORRUPTED_BACKUP_PREFIX, QUARANTINE_BACKUP_PREFIX, PRACTICE_HISTORY_BACKUP_PREFIX],
    },
    obsoleteLegacyKeys: [LEGACY_WRITE_SEQ_KEY],
    convertLegacy: (k, raw) => (k === DATA_EPOCH_KEY ? convertLegacyEpochs(raw) : raw),
    conflictPrefixFor: (k) =>
      k === STORAGE_KEY
        ? CORRUPTED_BACKUP_PREFIX
        : k === PRACTICE_HISTORY_KEY
          ? PRACTICE_HISTORY_BACKUP_PREFIX
          : null,
  });
}

let shared: LocalDb | null = null;
export function appLocalDb(): LocalDb {
  shared ??= createAppLocalDb();
  return shared;
}
/** Test helper: drop the shared connection (e.g. after replacing the IndexedDB factory). */
export function resetAppLocalDbForTests(): void {
  shared?.close();
  shared = null;
}

export type TicketLike = SaveTicket | null | undefined | PromiseLike<SaveTicket | null | undefined>;

export interface GameDataStore {
  /** Reads the scope token in a transaction. `null` = no valid ticket (the run cannot be saved). */
  openTicket(scope: EpochScope, sessionId: string): Promise<SaveTicket | null>;
  saveClassic(record: GameRecord, ticket: TicketLike): Promise<SaveOutcome>;
  savePractice(summary: PracticeSummary, ticket: TicketLike): Promise<SaveOutcome>;
  /** Atomic per call: tokens of `scopes` replaced + their documents deleted, or nothing. */
  clearScopes(
    scopes: readonly EpochScope[],
  ): Promise<{ ok: true; removed: readonly string[] } | { ok: false; error: DbFailure }>;
  /** Every document from ONE readonly transaction (a consistent snapshot). */
  readDocuments(): Promise<
    { ok: true; docs: ReadonlyMap<string, string> } | { ok: false; error: DbFailure }
  >;
}

export function createGameDataStore(
  options: {
    db?: LocalDb;
    appVersion?: string;
    now?: () => number;
    randomId?: IdGenerator;
    notify?: (scopes: readonly EpochScope[]) => void;
  } = {},
): GameDataStore {
  const db = () => options.db ?? appLocalDb();
  const randomId = options.randomId ?? defaultBackupId;
  const notify = options.notify ?? ((s) => notifyDataChanged(s));

  const save = async (
    scope: EpochScope,
    sessionId: string,
    ticketLike: TicketLike,
    write: (view: Parameters<Parameters<LocalDb['mutate']>[0]>[0]) => SaveOutcome,
  ): Promise<SaveOutcome> => {
    let ticket: unknown;
    try {
      ticket = await ticketLike;
    } catch {
      ticket = null;
    }
    // No valid ticket ⇒ never saved (never replaced by a fresh one: that would undo a clear).
    if (!isSaveTicket(ticket, scope) || ticket.sessionId !== sessionId) {
      // No ticket at all is usually the database being unavailable: say so (more useful to the
      // player than "could not confirm"). The run is still not saved either way.
      if (ticket === null || ticket === undefined) {
        const probe = await db().read(() => null);
        if (!probe.ok) return fail(toStorageError(probe.error));
      }
      return { status: 'failed', error: 'invalid-ticket' };
    }
    const r = await db().mutate((view) => {
      const epochs = readEpochs(view);
      if (!epochs.ok) return { value: fail('corrupted'), commit: false };
      if (epochs.epochs[scope] !== ticket.epoch) return { value: fail('cleared'), commit: false };
      const outcome = write(view);
      return { value: outcome, commit: outcome.status === 'saved' };
    });
    if (!r.ok) return fail(toStorageError(r.error));
    if (r.value.status === 'saved') notify([scope]);
    return r.value;
  };

  return {
    async openTicket(scope, sessionId) {
      const r = await db().read((view) => {
        const e = readEpochs(view);
        return e.ok ? { scope, epoch: e.epochs[scope], sessionId } : null;
      });
      return r.ok ? r.value : null;
    },
    saveClassic: (record, ticket) =>
      save('classic', record.sessionId, ticket, (view) =>
        createLocalStorageRepository({
          getStorage: () => view,
          ...(options.appVersion ? { appVersion: options.appVersion } : {}),
          ...(options.now ? { now: options.now } : {}),
          randomId,
        }).save(record),
      ),
    savePractice: (summary, ticket) =>
      save('practice', summary.id, ticket, (view) =>
        createPracticeRepository({
          getStorage: () => view,
          ...(options.now ? { now: options.now } : {}),
          randomId,
        }).save(summary),
      ),
    async clearScopes(scopes) {
      if (scopes.length === 0) return { ok: true, removed: [] };
      const r = await db().mutate((view) => {
        rotateEpochs(view, scopes, randomId);
        const removed = view.keys().filter((k) => scopes.some((s) => owned(k, s)));
        for (const k of removed) view.removeItem(k);
        return { value: removed, commit: true };
      });
      if (!r.ok) return { ok: false, error: r.error };
      notify(scopes);
      return { ok: true, removed: r.value };
    },
    async readDocuments() {
      const r = await db().read((view) => new Map(view.keys().map((k) => [k, view.getItem(k)!])));
      return r.ok ? { ok: true, docs: r.value } : { ok: false, error: r.error };
    },
  };
}

const fail = (error: StorageErrorKind): SaveOutcome => ({ status: 'failed', error });

/** Controller sinks (Classic / Practice): ticket at run start, transactional save at the end. */
export function classicSink(store: GameDataStore = createGameDataStore()) {
  return {
    openTicket: (sessionId: string) => store.openTicket('classic', sessionId),
    save: (record: GameRecord, ticket?: unknown) => store.saveClassic(record, ticket as TicketLike),
  };
}

export function practiceSink(store: GameDataStore = createGameDataStore()) {
  return {
    openTicket: (sessionId: string) => store.openTicket('practice', sessionId),
    save: (summary: PracticeSummary, ticket?: unknown) =>
      store.savePractice(summary, ticket as TicketLike),
  };
}
