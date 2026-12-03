/**
 * Local data management (Phase 2C): export to JSON and scoped clearing.
 *
 * Export (Review P2-02) is a LOCAL GAME DATA EXPORT, not a system backup: it contains the validated
 * Classic records / lifetime stats / ruleset bests, the practice history and the settings — not the
 * recovery / quarantine backups, the full session ledger or the raw storage payloads — and there is no
 * import. Every read is checked: "no data" and "data that cannot be read" are never confused, so a
 * failed export is never presented as a successful (empty) one.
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
  createLocalStorageRepository,
  type StorageLike,
} from '@/features/game/infrastructure/storage/local-storage-repository';
import {
  createPracticeRepository,
  PRACTICE_CONFIG_KEY,
  PRACTICE_HISTORY_BACKUP_PREFIX,
  PRACTICE_HISTORY_KEY,
  resetPracticeConfigMemory,
} from '@/features/game/infrastructure/storage/practice-repository';
import type { GameRecord, LifetimeStats, RulesetBest } from '@/features/game/domain/types';
import type { PracticeSummary } from '@/features/game/domain/practice-summary';
import { DATA_EPOCH_KEY, type EpochScope } from '@/features/game/infrastructure/storage/data-epoch';
import {
  createGameDataStore,
  type GameDataStore,
  LEGACY_WRITE_SEQ_KEY,
} from '@/features/game/infrastructure/storage/local-db-repository';
import { notifyDataChanged } from './data-events';
import { TUTORIAL_KEY } from '@/features/onboarding/tutorial-progress';
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  validateSettings,
  type Settings,
} from '@/features/settings/settings-model';

export { DATA_CHANGED_EVENT, notifyDataChanged, subscribeDataChanged } from './data-events';

export const EXPORT_SCHEMA_VERSION = 1;

export type DataScope = 'classic' | 'practice' | 'tutorial' | 'settings';

/**
 * Every localStorage key Motion Eye owns, by scope. `prefix` entries match backup keys. Since ADR-001
 * the Classic / practice documents live in IndexedDB; their localStorage keys are LEGACY copies (only
 * until the one-time migration, or written by a still-open old-version tab) and are cleared with their
 * scope. The practice config, tutorial flag and settings are localStorage preferences.
 */
export const OWNED_KEYS: Readonly<
  Record<DataScope, readonly { readonly key: string; readonly prefix?: true }[]>
> = {
  classic: [
    { key: STORAGE_KEY },
    { key: CORRUPTED_BACKUP_PREFIX, prefix: true },
    { key: QUARANTINE_BACKUP_PREFIX, prefix: true },
    // obsolete Phase 2D-1 coordination markers (legacy; normally removed by the migration)
    { key: DATA_EPOCH_KEY },
    { key: LEGACY_WRITE_SEQ_KEY },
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
  let storage: DataStorage | null;
  try {
    storage = getStorage();
  } catch {
    storage = null;
  }
  if (!storage) {
    // Nothing persisted can be removed; the in-memory practice fallback is the only copy left.
    if (scopes.includes('practice')) resetPracticeConfigMemory();
    return { ok: false, removed: [], failed: ['storage-unavailable'] };
  }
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
  // In-memory copies are part of the scope (Review P2-01): the practice config fallback is forgotten
  // unless its stored key could not be removed (then storage still holds the truth).
  if (scopes.includes('practice') && !failed.includes(PRACTICE_CONFIG_KEY))
    resetPracticeConfigMemory();
  notifyDataChanged(scopes);
  return { ok: failed.length === 0, removed, failed };
}

export type ExportBlock = 'storage' | 'classic' | 'practice' | 'settings';
export type ExportIssueKind =
  | 'unavailable'
  | 'read-error'
  | 'parse-error'
  | 'invalid'
  | 'unsupported-schema'
  | 'partial-recovery';
export interface ExportIssue {
  readonly block: ExportBlock;
  readonly kind: ExportIssueKind;
}

export interface LocalDataExport {
  readonly exportSchemaVersion: typeof EXPORT_SCHEMA_VERSION;
  readonly kind: 'motion-eye-local-data';
  /** Local, unverified client data — never usable as a verified / leaderboard result. */
  readonly verification: 'local-unverified';
  /** A game data export, not a restorable system backup (no import exists). */
  readonly scope: 'game-data-export';
  /** `partial` = some blocks could not be exported (see `issues`); chosen explicitly by the player. */
  readonly completeness: 'complete' | 'partial';
  readonly issues: readonly ExportIssue[];
  /**
   * Historical data completeness (Phase 2D-1) — independent of `completeness`: whether the career
   * statistics were EVER damaged and only partly recovered (a past recovery note that is still kept,
   * or a recovery happening now). A complete export of possibly-incomplete history is possible.
   */
  readonly historicalDataStatus: 'complete' | 'possibly-incomplete' | 'unknown';
  /** Summary of the kept recovery note (no backup contents, no raw data). */
  readonly recovery: {
    readonly at: number;
    readonly state: 'partial' | 'unrecoverable';
    readonly issues: readonly string[];
  } | null;
  readonly notice: string;
  readonly exportedAt: string;
  readonly appVersion: string;
  readonly classic: {
    readonly schemaVersion: number;
    readonly records: readonly GameRecord[] | null;
    readonly lifetimeStats: LifetimeStats | null;
    readonly rulesetBests: Readonly<Record<string, RulesetBest>> | null;
  };
  readonly practice: { readonly history: readonly PracticeSummary[] | null };
  readonly settings: Settings | null;
}

export type ExportOutcome =
  | { readonly status: 'success'; readonly data: LocalDataExport; readonly empty: boolean }
  | {
      readonly status: 'partial';
      readonly data: LocalDataExport;
      readonly issues: readonly ExportIssue[];
    }
  | { readonly status: 'failed'; readonly issues: readonly ExportIssue[] };

const NOTICE =
  'Local, unverified game data exported from this browser. It is not a complete system backup and cannot be imported as verified results.';

/**
 * Builds the export from Motion Eye's own keys only, through the same validating repositories the game
 * uses. Missing keys are empty data; unreadable / unparsable / invalid / newer-schema data is an
 * ISSUE, never "empty". `failed` when nothing could be exported.
 */
export function buildExport(
  getStorage: () => DataStorage | null = defaultStorage,
  now: () => Date = () => new Date(),
): ExportOutcome {
  let s: DataStorage | null;
  try {
    s = getStorage();
  } catch {
    s = null;
  }
  if (!s) return { status: 'failed', issues: [{ block: 'storage', kind: 'unavailable' }] };
  const storage: StorageLike = s;
  const issues: ExportIssue[] = [];

  // Classic — validated (and, if damaged, salvaged) by the repository; reads never write.
  let classic: LocalDataExport['classic'] = {
    schemaVersion: SCHEMA_VERSION,
    records: null,
    lifetimeStats: null,
    rulesetBests: null,
  };
  // ONE snapshot (one read / parse / validation / recovery evaluation) — Phase 2D-1.
  const snap = createLocalStorageRepository({
    getStorage: () => storage,
    appVersion: APP_VERSION,
  }).snapshot();
  const health = snap.health;
  if (health.state === 'ok' || health.state === 'partial') {
    if (health.state === 'partial') issues.push({ block: 'classic', kind: 'partial-recovery' });
    const bests: Record<string, RulesetBest> = Object.create(null) as Record<string, RulesetBest>;
    for (const b of snap.rulesetBests) bests[b.rulesetVersion] = b;
    classic = {
      schemaVersion: SCHEMA_VERSION,
      records: snap.records,
      lifetimeStats: snap.lifetimeStats,
      rulesetBests: bests,
    };
  } else if (health.state === 'unrecoverable')
    issues.push({ block: 'classic', kind: 'parse-error' });
  else if (health.state === 'unsupported')
    issues.push({ block: 'classic', kind: 'unsupported-schema' });
  else issues.push({ block: 'classic', kind: 'read-error' });

  // Practice history.
  let history: readonly PracticeSummary[] | null = null;
  const practice = createPracticeRepository({ getStorage: () => storage }).list();
  if (practice.status === 'ok') history = practice.value;
  else if (practice.error === 'corrupted') {
    // Valid sessions only; nothing valid is "unknown", never an empty history.
    history = practice.value.length ? practice.value : null;
    issues.push({
      block: 'practice',
      kind: practice.value.length ? 'partial-recovery' : 'invalid',
    });
  } else
    issues.push({
      block: 'practice',
      kind: practice.error === 'unknown-version' ? 'unsupported-schema' : 'read-error',
    });

  // Settings — a missing key is the defaults; a broken value is an issue (not silently defaults).
  let settings: Settings | null = null;
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (raw === null) settings = DEFAULT_SETTINGS;
    else {
      try {
        const parsed: unknown = JSON.parse(raw);
        const ok =
          typeof parsed === 'object' &&
          parsed !== null &&
          (parsed as { version?: unknown }).version === 1;
        if (ok) settings = validateSettings(parsed);
        else issues.push({ block: 'settings', kind: 'invalid' });
      } catch {
        issues.push({ block: 'settings', kind: 'parse-error' });
      }
    }
  } catch {
    issues.push({ block: 'settings', kind: 'read-error' });
  }

  const note =
    health.state === 'ok'
      ? health.lastRecovery
      : health.state === 'partial'
        ? (snap.recoveryNote ?? null)
        : null;
  const historicalDataStatus: LocalDataExport['historicalDataStatus'] =
    health.state === 'ok'
      ? health.incomplete
        ? 'possibly-incomplete'
        : 'complete'
      : health.state === 'partial'
        ? health.incomplete
          ? 'possibly-incomplete'
          : 'complete'
        : 'unknown';
  const recovery = note ? { at: note.at, state: note.state, issues: [...note.issues] } : null;

  const nothing = classic.records === null && history === null && settings === null;
  if (nothing) return { status: 'failed', issues };
  const data: LocalDataExport = {
    exportSchemaVersion: EXPORT_SCHEMA_VERSION,
    kind: 'motion-eye-local-data',
    verification: 'local-unverified',
    scope: 'game-data-export',
    completeness: issues.length ? 'partial' : 'complete',
    issues,
    historicalDataStatus,
    recovery,
    notice: NOTICE,
    exportedAt: now().toISOString(),
    appVersion: APP_VERSION,
    classic,
    practice: { history },
    settings,
  };
  if (issues.length) return { status: 'partial', data, issues };
  return {
    status: 'success',
    data,
    empty: (classic.records?.length ?? 0) === 0 && (history?.length ?? 0) === 0,
  };
}

/** `motion-eye-export-YYYY-MM-DD.json` (local date). */
export function exportFileName(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `motion-eye-export-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

/**
 * Starts a JSON download in the browser (player-initiated only). Returns the file name; throws when
 * the download could not be started. Starting a download does NOT prove the file was saved.
 */
export function downloadExport(data: LocalDataExport): string {
  const name = exportFileName();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  return name;
}

export type ScopeClearStatus = 'cleared' | 'failed';
export interface ScopedClearResult extends ClearResult {
  /** Per requested scope (Clear All spans IndexedDB and localStorage: no cross-system atomicity). */
  readonly scopes: Readonly<Partial<Record<DataScope, ScopeClearStatus>>>;
}

const scopeOfKey = (key: string): DataScope | null => {
  for (const scope of Object.keys(OWNED_KEYS) as DataScope[])
    if (OWNED_KEYS[scope].some((o) => (o.prefix ? key.startsWith(o.key) : key === o.key)))
      return scope;
  return null;
};

/**
 * Clears scopes (ADR-001, Phase 2D-1 review P1-03):
 *  1. Classic / practice game data: ONE IndexedDB transaction replaces the scope tokens and deletes every
 *     document of those scopes — both or neither. Runs whose ticket was read before it can never write
 *     the cleared data back; runs started afterwards save normally.
 *  2. Only if step 1 committed (or was not needed): the localStorage parts of the scopes — legacy
 *     copies, practice setup, tutorial flag, settings.
 * A scope whose database part failed keeps ALL its data (nothing irreversible happens to it). The
 * result is reported per scope; `ok` only if every scope cleared.
 */
export async function clearLocalDataCoordinated(
  scopes: readonly DataScope[],
  options: { store?: GameDataStore; getStorage?: () => DataStorage | null } = {},
): Promise<ScopedClearResult> {
  const store = options.store ?? createGameDataStore();
  const dbScopes = scopes.filter((x): x is EpochScope => x === 'classic' || x === 'practice');
  const db = dbScopes.length
    ? await store.clearScopes(dbScopes)
    : ({ ok: true, removed: [] } as const);
  const status: Partial<Record<DataScope, ScopeClearStatus>> = {};
  const lsScopes = db.ok ? [...scopes] : scopes.filter((x) => !dbScopes.includes(x as EpochScope));
  if (!db.ok) for (const x of dbScopes) status[x] = 'failed';
  let ls: ClearResult = { ok: true, removed: [], failed: [] };
  if (lsScopes.length) ls = clearLocalData(lsScopes, options.getStorage ?? defaultStorage);
  const unavailable = ls.failed.includes('storage-unavailable');
  for (const x of lsScopes) {
    // Without localStorage there is nothing persisted there to remove for the game-data scopes.
    const failedHere = unavailable
      ? x === 'settings' || x === 'tutorial'
      : ls.failed.some((k) => scopeOfKey(k) === x);
    status[x] = failedHere ? 'failed' : 'cleared';
  }
  const removed = [...(db.ok ? db.removed : []), ...ls.removed];
  const failed = (Object.keys(status) as DataScope[]).filter((x) => status[x] === 'failed');
  if (!db.ok) notifyDataChanged(lsScopes);
  return { ok: failed.length === 0, removed, failed, scopes: status };
}

/** A read-only view: game documents from one database snapshot, settings from localStorage. */
function exportView(
  docs: ReadonlyMap<string, string> | null,
  local: () => DataStorage | null,
): DataStorage {
  const unreadable = () => {
    throw new DOMException('local game data unavailable', 'InvalidStateError');
  };
  return {
    getItem: (k: string) => {
      if (k === SETTINGS_KEY) {
        const s = local();
        if (!s) throw new DOMException('storage unavailable', 'SecurityError');
        return s.getItem(k);
      }
      return docs ? (docs.get(k) ?? null) : unreadable();
    },
    setItem: () => unreadable(),
    removeItem: () => unreadable(),
    key: () => null,
    length: 0,
  };
}

/**
 * Export (ADR-001): the Classic and practice blocks come from ONE readonly IndexedDB transaction (a
 * consistent snapshot); settings come from localStorage — so the whole file is not one atomic
 * cross-storage snapshot (documented). If the database cannot be read the export FAILS (never an
 * "empty" or settings-only file that could be mistaken for a backup of the records).
 */
export async function buildExportCoordinated(
  options: { store?: GameDataStore; getStorage?: () => DataStorage | null; now?: () => Date } = {},
): Promise<ExportOutcome> {
  const store = options.store ?? createGameDataStore();
  const r = await store.readDocuments();
  // Game records unreadable → nothing worth exporting: fail (never a settings-only "backup").
  if (!r.ok) return { status: 'failed', issues: [{ block: 'storage', kind: 'unavailable' }] };
  const local = options.getStorage ?? defaultStorage;
  return buildExport(() => exportView(r.docs, local), options.now);
}
