/**
 * Local data management (Phase 2C): export to JSON and scoped clearing.
 *
 * Motion Eye OWNS exactly the keys / key prefixes listed in {@link OWNED_KEYS}. Nothing else in the
 * origin's localStorage is read, exported or removed (never `localStorage.clear()`). The locale lives in
 * a cookie and is not part of local data management.
 */
import { APP_VERSION } from '@/config/app';
import {
  CORRUPTED_BACKUP_PREFIX,
  QUARANTINE_BACKUP_PREFIX,
  SCHEMA_VERSION,
  STORAGE_KEY,
} from '@/features/game/infrastructure/storage/local-storage-repository';
import {
  PRACTICE_CONFIG_KEY,
  PRACTICE_HISTORY_BACKUP_PREFIX,
  PRACTICE_HISTORY_KEY,
} from '@/features/game/infrastructure/storage/practice-repository';
import { TUTORIAL_KEY } from '@/features/onboarding/tutorial-progress';
import { readSettings, SETTINGS_KEY } from '@/features/settings/settings-model';

export const EXPORT_SCHEMA_VERSION = 1;
export const DATA_CHANGED_EVENT = 'motion-eye:data-changed';

export type DataScope = 'classic' | 'practice' | 'tutorial' | 'settings';

/** Every key Motion Eye writes, by scope. `prefix` entries match backup keys `<prefix><timestamp>`. */
export const OWNED_KEYS: Readonly<
  Record<DataScope, readonly { readonly key: string; readonly prefix?: true }[]>
> = {
  classic: [
    { key: STORAGE_KEY },
    { key: CORRUPTED_BACKUP_PREFIX, prefix: true },
    { key: QUARANTINE_BACKUP_PREFIX, prefix: true },
  ],
  practice: [
    { key: PRACTICE_HISTORY_KEY },
    { key: PRACTICE_HISTORY_BACKUP_PREFIX, prefix: true },
    { key: PRACTICE_CONFIG_KEY },
  ],
  tutorial: [{ key: TUTORIAL_KEY }],
  settings: [{ key: SETTINGS_KEY }],
};

export type DataStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

const defaultStorage = (): DataStorage | null => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

/** Lists the existing keys of the given scopes (exact keys and backup prefixes only). */
export function ownedKeysPresent(storage: DataStorage, scopes: readonly DataScope[]): string[] {
  const all: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k !== null) all.push(k);
  }
  const out = new Set<string>();
  for (const scope of scopes)
    for (const o of OWNED_KEYS[scope])
      for (const k of all) if (o.prefix ? k.startsWith(o.key) : k === o.key) out.add(k);
  return [...out];
}

export interface ClearResult {
  readonly ok: boolean;
  readonly removed: readonly string[];
  readonly failed: readonly string[];
}

/** Removes only Motion Eye's own keys of the given scopes. Reports keys that could not be removed. */
export function clearLocalData(
  scopes: readonly DataScope[],
  getStorage: () => DataStorage | null = defaultStorage,
): ClearResult {
  const storage = getStorage();
  if (!storage) return { ok: false, removed: [], failed: ['storage-unavailable'] };
  let keys: string[];
  try {
    keys = ownedKeysPresent(storage, scopes);
  } catch {
    return { ok: false, removed: [], failed: ['storage-unavailable'] };
  }
  const removed: string[] = [];
  const failed: string[] = [];
  for (const k of keys) {
    try {
      storage.removeItem(k);
      if (storage.getItem(k) === null) removed.push(k);
      else failed.push(k);
    } catch {
      failed.push(k);
    }
  }
  notifyDataChanged();
  return { ok: failed.length === 0, removed, failed };
}

const parse = (raw: string | null): unknown => {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return { unreadable: true }; // never export broken raw strings as if they were data
  }
};

export interface LocalDataExport {
  readonly exportSchemaVersion: typeof EXPORT_SCHEMA_VERSION;
  readonly kind: 'motion-eye-local-data';
  /** Local, unverified client data — never usable as a verified / leaderboard result. */
  readonly verification: 'local-unverified';
  readonly notice: string;
  readonly exportedAt: string;
  readonly appVersion: string;
  readonly classic: {
    readonly schemaVersion: number | null;
    readonly records: unknown;
    readonly lifetimeStats: unknown;
    readonly rulesetBests: unknown;
  };
  readonly practice: { readonly history: unknown };
  readonly settings: unknown;
}

/** Builds the export object from Motion Eye's own keys only (no cookies, no other keys). */
export function buildExport(
  getStorage: () => DataStorage | null = defaultStorage,
  now: () => Date = () => new Date(),
): LocalDataExport {
  const s = getStorage();
  const get = (k: string) => {
    try {
      return s?.getItem(k) ?? null;
    } catch {
      return null;
    }
  };
  const classic = parse(get(STORAGE_KEY)) as Record<string, unknown> | null;
  const practice = parse(get(PRACTICE_HISTORY_KEY)) as Record<string, unknown> | null;
  return {
    exportSchemaVersion: EXPORT_SCHEMA_VERSION,
    kind: 'motion-eye-local-data',
    verification: 'local-unverified',
    notice:
      'Local, unverified data exported from this browser. It cannot be imported as verified results.',
    exportedAt: now().toISOString(),
    appVersion: APP_VERSION,
    classic: {
      schemaVersion: typeof classic?.version === 'number' ? classic.version : SCHEMA_VERSION,
      records: classic?.records ?? [],
      lifetimeStats: classic?.lifetimeStats ?? null,
      rulesetBests: classic?.rulesetBests ?? {},
    },
    practice: { history: practice?.sessions ?? [] },
    settings: readSettings(s),
  };
}

/** `motion-eye-backup-YYYY-MM-DD.json` (local date). */
export function exportFileName(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `motion-eye-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

/** Triggers a JSON download in the browser (player-initiated only). */
export function downloadExport(data: LocalDataExport = buildExport()): string {
  const name = exportFileName();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  return name;
}

/** Same-tab change notification (the `storage` event only reaches other tabs). */
export function notifyDataChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(DATA_CHANGED_EVENT));
}

export function subscribeDataChanged(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key.startsWith('motion-eye:')) onChange();
  };
  window.addEventListener(DATA_CHANGED_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(DATA_CHANGED_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}
