/**
 * Coordinated save sinks for the GameController (Phase 2D-1, TD-01).
 *
 * `openTicket()` is called when a run STARTS and captures the data epoch of its scope. `save()` runs
 * the whole repository save (read → validate / recover → modify → write) inside the cross-tab storage
 * lock and refuses to write if the scope was cleared after the run started. The returned promise
 * never rejects; every failure is a `failed` outcome with its reason.
 */
import type { PracticeSummary } from '../../domain/practice-summary';
import type { GameRecord, SaveOutcome, StorageErrorKind } from '../../domain/types';
import { readEpoch, type EpochScope } from './data-epoch';
import type { StorageLike } from './local-storage-repository';
import { appStorageLock, type StorageLock } from './storage-lock';

export interface SaveTicket {
  readonly scope: EpochScope;
  readonly epoch: number;
}

export interface CoordinatedSink<T> {
  openTicket(): SaveTicket;
  save(value: T, ticket?: unknown): Promise<SaveOutcome>;
}

const defaultStorage = (): StorageLike | null => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

const isTicket = (t: unknown, scope: EpochScope): t is SaveTicket =>
  typeof t === 'object' &&
  t !== null &&
  (t as SaveTicket).scope === scope &&
  typeof (t as SaveTicket).epoch === 'number';

function coordinated<T>(
  scope: EpochScope,
  save: (value: T) => SaveOutcome,
  options: { lock?: StorageLock; getStorage?: () => StorageLike | null } = {},
): CoordinatedSink<T> {
  const lock = options.lock ?? appStorageLock();
  const getStorage = options.getStorage ?? defaultStorage;
  const storage = () => {
    try {
      return getStorage();
    } catch {
      return null;
    }
  };
  return {
    openTicket: () => ({ scope, epoch: readEpoch(storage(), scope) }),
    async save(value, ticket) {
      const r = await lock.run((): SaveOutcome => {
        if (isTicket(ticket, scope) && readEpoch(storage(), scope) > ticket.epoch)
          return { status: 'failed', error: 'cleared' };
        return save(value);
      });
      return r.ok ? r.value : { status: 'failed', error: r.error satisfies StorageErrorKind };
    },
  };
}

export function coordinatedClassicSink(
  repository: { save(r: GameRecord): SaveOutcome },
  options?: { lock?: StorageLock; getStorage?: () => StorageLike | null },
): CoordinatedSink<GameRecord> {
  return coordinated('classic', (r) => repository.save(r), options);
}

export function coordinatedPracticeSink(
  repository: { save(s: PracticeSummary): SaveOutcome },
  options?: { lock?: StorageLock; getStorage?: () => StorageLike | null },
): CoordinatedSink<PracticeSummary> {
  return coordinated('practice', (s) => repository.save(s), options);
}
