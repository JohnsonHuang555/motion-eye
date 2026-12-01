/**
 * Data epochs (Phase 2D-1, TD-01 "clear vs pending save").
 *
 *   motion-eye:data-epoch   { version: 1, classic: n, practice: n }
 *
 * Clearing a scope increments its epoch (inside the storage lock, before the keys are removed). A run
 * captures the epoch when it STARTS; its save is refused (`cleared`) if the epoch grew meanwhile. So a
 * run that was already going on — in this or another tab — when the player confirmed "clear" can
 * never write the cleared records / statistics back. Runs started after the clear save normally.
 *
 * The key is a coordination marker, not player data: "clear all" keeps it (it only grows) and it is
 * never exported. A missing / unreadable marker reads as 0; a smaller stored value than a run's
 * captured epoch (marker removed by hand) never blocks a save.
 */
import type { StorageLike } from './local-storage-repository';

export const DATA_EPOCH_KEY = 'motion-eye:data-epoch';
export type EpochScope = 'classic' | 'practice';

type Epochs = Record<EpochScope, number>;

const isCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

function readAll(storage: StorageLike | null): Epochs {
  const zero: Epochs = { classic: 0, practice: 0 };
  if (!storage) return zero;
  try {
    const raw = storage.getItem(DATA_EPOCH_KEY);
    if (!raw) return zero;
    const p: unknown = JSON.parse(raw);
    if (typeof p !== 'object' || p === null) return zero;
    const o = p as Record<string, unknown>;
    return {
      classic: isCount(o.classic) ? o.classic : 0,
      practice: isCount(o.practice) ? o.practice : 0,
    };
  } catch {
    return zero;
  }
}

export function readEpoch(storage: StorageLike | null, scope: EpochScope): number {
  return readAll(storage)[scope];
}

/** Increments the epochs of `scopes`; returns false if the marker could not be written. */
export function bumpEpochs(storage: StorageLike | null, scopes: readonly EpochScope[]): boolean {
  if (!storage || scopes.length === 0) return scopes.length === 0;
  const next = readAll(storage);
  for (const s of scopes) next[s] += 1;
  const value = JSON.stringify({ version: 1, ...next });
  try {
    storage.setItem(DATA_EPOCH_KEY, value);
    return storage.getItem(DATA_EPOCH_KEY) === value;
  } catch {
    return false;
  }
}
