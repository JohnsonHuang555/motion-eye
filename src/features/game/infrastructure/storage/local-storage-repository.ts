/**
 * LocalStorage RecordRepository — schema V2.
 *
 * One key (`motion-eye:records`) holds one versioned payload, written with a single `setItem`, so recent
 * records, lifetime statistics, ruleset bests and the idempotency ledger can never be partially written:
 *
 *   { version: 2, meta, records[≤200], lifetimeStats, rulesetBests{}, recentSessionIds[≤1000], quarantine[≤50] }
 *
 * Versions (P1-02): `version` is the SCHEMA version of this payload; `rulesetVersion` (per record and per
 * best) is the GAME RULES version a run was played under; `meta.appVersion` is the app release that last
 * wrote the payload. Records of any well-formed ruleset id are kept — a ruleset update never invalidates
 * history.
 *
 * Policies:
 * - V1 payloads are migrated in memory on read (lossless: invalid V1 entries go to quarantine, valid ones
 *   seed the statistics) and persisted by the next successful save. Until then the V1 value is untouched,
 *   so a failed write leaves the original data intact. Statistics are rebuilt only from the V1 records
 *   that still exist — records V1 had already pruned cannot be recovered (documented limitation).
 * - Invalid entries inside an otherwise valid payload are moved to `quarantine` (never silently deleted).
 * - Corrupted payloads (bad JSON / broken structure / inconsistent statistics): the raw value is copied to
 *   `motion-eye:records:corrupted:<ts>` and read back; only after a verified backup is the payload rebuilt
 *   (salvaging valid records). If the backup fails, the original is never overwritten (`backup-failed`).
 * - Unknown newer schema versions are read-only.
 * - Debug results are never written; duplicates (by session id) never count twice.
 *
 * Idempotency scope: a session id is a duplicate if it appears in the recent records or in
 * `recentSessionIds`, the ids of the last 1000 saved runs (~35 KB). Re-submitting a session older than
 * that window would be accepted again; real duplicates come from the same in-memory session within
 * seconds (the controller also commits once), so the bounded window is a deliberate size trade-off.
 */
import {
  addToLifetime,
  addToRulesetBest,
  aggregate,
  createRulesetDictionary,
  EMPTY_LIFETIME_STATS,
  ownEntry,
  validateLifetimeStats,
  validateRecord,
  validateRulesetBest,
} from '../../domain/records';
import type {
  GameRecord,
  LifetimeStats,
  LoadOutcome,
  RecordRepository,
  RulesetBest,
  SaveOutcome,
  StorageErrorKind,
} from '../../domain/types';

export const STORAGE_KEY = 'motion-eye:records';
export const CORRUPTED_BACKUP_PREFIX = `${STORAGE_KEY}:corrupted:`;
export const QUARANTINE_BACKUP_PREFIX = `${STORAGE_KEY}:quarantine:`;
export const SCHEMA_VERSION = 2;
export const MAX_RECORDS = 200;
export const MAX_LEDGER_IDS = 1000;
export const MAX_QUARANTINE = 50;

/** Minimal Storage surface so tests can inject failing implementations. */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export interface QuarantinedEntry {
  readonly reason: string;
  readonly at: number;
  readonly value: unknown;
}

export interface RecordSchemaV2 {
  readonly version: 2;
  readonly meta: {
    readonly appVersion: string;
    readonly updatedAt: number;
    readonly migratedFrom?: 1;
  };
  readonly records: readonly GameRecord[];
  readonly lifetimeStats: LifetimeStats;
  readonly rulesetBests: Readonly<Record<string, RulesetBest>>;
  readonly recentSessionIds: readonly string[];
  readonly quarantine: readonly QuarantinedEntry[];
}

export interface RepositoryOptions {
  readonly getStorage?: () => StorageLike | null;
  readonly appVersion?: string;
  readonly now?: () => number;
}

type ReadResult =
  | { kind: 'ok'; data: RecordSchemaV2; dirty: boolean }
  | { kind: 'corrupted'; raw: string; salvage: RecordSchemaV2 }
  | { kind: 'error'; error: StorageErrorKind };

function errorKind(err: unknown): StorageErrorKind {
  const name = (err as { name?: unknown } | null)?.name;
  const code = (err as { code?: unknown } | null)?.code;
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22)
    return 'quota-exceeded';
  if (name === 'SecurityError') return 'unavailable';
  return 'unknown';
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export function createLocalStorageRepository(
  optionsOrGetStorage: RepositoryOptions | (() => StorageLike | null) = {},
): RecordRepository {
  const options: RepositoryOptions =
    typeof optionsOrGetStorage === 'function'
      ? { getStorage: optionsOrGetStorage }
      : optionsOrGetStorage;
  const getStorage = options.getStorage ?? defaultStorage;
  const appVersion = options.appVersion ?? '0.0.0';
  const now = options.now ?? (() => Date.now());

  const empty = (
    records: readonly GameRecord[] = [],
    quarantine: QuarantinedEntry[] = [],
  ): RecordSchemaV2 => {
    const unique = dedupe(records).slice(0, MAX_RECORDS);
    const { lifetime, rulesetBests } = aggregate(dedupe(records));
    return {
      version: 2,
      meta: { appVersion, updatedAt: now() },
      records: unique,
      lifetimeStats: lifetime,
      rulesetBests,
      recentSessionIds: dedupe(records)
        .map((r) => r.sessionId)
        .slice(0, MAX_LEDGER_IDS),
      quarantine,
    };
  };

  /** Splits raw entries into valid records and quarantined ones. */
  const sift = (entries: readonly unknown[], at: number) => {
    const valid: GameRecord[] = [];
    const quarantined: QuarantinedEntry[] = [];
    for (const e of entries) {
      const v = validateRecord(e);
      if (v.ok) valid.push(v.value);
      else quarantined.push({ reason: v.issues.join('; '), at, value: e });
    }
    return { valid, quarantined };
  };

  const storage = (): StorageLike | { error: StorageErrorKind } => {
    try {
      const s = getStorage();
      return s ?? { error: 'unavailable' };
    } catch {
      return { error: 'unavailable' };
    }
  };

  const read = (): ReadResult => {
    const s = storage();
    if ('error' in s) return { kind: 'error', error: s.error };
    let raw: string | null;
    try {
      raw = s.getItem(STORAGE_KEY);
    } catch (err) {
      const k = errorKind(err);
      return { kind: 'error', error: k === 'unknown' ? 'unavailable' : k };
    }
    if (raw === null) return { kind: 'ok', data: empty(), dirty: false };

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { kind: 'corrupted', raw, salvage: empty() };
    }
    if (!isObject(parsed)) return { kind: 'corrupted', raw, salvage: empty() };
    const { version } = parsed;
    if (typeof version === 'number' && Number.isInteger(version) && version > SCHEMA_VERSION)
      return { kind: 'error', error: 'unknown-version' };

    const at = now();
    if (version === 1) {
      if (!Array.isArray(parsed.records)) return { kind: 'corrupted', raw, salvage: empty() };
      const { valid, quarantined } = sift(parsed.records, at);
      const migrated = empty(valid, quarantined.slice(0, MAX_QUARANTINE));
      if (quarantined.length > MAX_QUARANTINE) return { kind: 'corrupted', raw, salvage: migrated }; // too much invalid data: back up first
      return {
        kind: 'ok',
        data: { ...migrated, meta: { ...migrated.meta, migratedFrom: 1 } },
        dirty: true,
      };
    }
    if (version !== 2) return { kind: 'corrupted', raw, salvage: empty() };

    const recordsRaw = Array.isArray(parsed.records) ? parsed.records : null;
    const salvage = () => empty(recordsRaw ? sift(recordsRaw, at).valid : []);
    const lifetime = validateLifetimeStats(parsed.lifetimeStats);
    const bestsRaw = parsed.rulesetBests;
    const ledger = parsed.recentSessionIds;
    const quarantine = parsed.quarantine;
    if (
      !recordsRaw ||
      !lifetime.ok ||
      !isObject(bestsRaw) ||
      !Array.isArray(ledger) ||
      !ledger.every((id) => typeof id === 'string') ||
      !Array.isArray(quarantine)
    )
      return { kind: 'corrupted', raw, salvage: salvage() };

    const rulesetBests = createRulesetDictionary();
    for (const [key, value] of Object.entries(bestsRaw)) {
      const b = validateRulesetBest(value);
      if (!b.ok || b.value.rulesetVersion !== key)
        return { kind: 'corrupted', raw, salvage: salvage() };
      rulesetBests[key] = b.value;
    }

    const { valid, quarantined } = sift(recordsRaw, at);
    const records = dedupe(valid);
    const totalBestGames = Object.values(rulesetBests).reduce((n, b) => n + b.games, 0);
    if (
      records.length > lifetime.value.totalGames ||
      totalBestGames !== lifetime.value.totalGames ||
      records.some((r) => r.finalScore > lifetime.value.bestScore)
    )
      return { kind: 'corrupted', raw, salvage: salvage() };

    return {
      kind: 'ok',
      data: {
        version: 2,
        meta: isObject(parsed.meta)
          ? (parsed.meta as RecordSchemaV2['meta'])
          : { appVersion, updatedAt: at },
        records,
        lifetimeStats: lifetime.value,
        rulesetBests,
        recentSessionIds: ledger as string[],
        quarantine: [...(quarantine as QuarantinedEntry[]), ...quarantined],
      },
      dirty: quarantined.length > 0 || records.length !== recordsRaw.length,
    };
  };

  const setVerified = (s: StorageLike, key: string, value: string): boolean => {
    try {
      s.setItem(key, value);
      return s.getItem(key) === value;
    } catch {
      return false;
    }
  };

  const write = (data: RecordSchemaV2): SaveOutcome => {
    const s = storage();
    if ('error' in s) return { status: 'failed', error: s.error };
    // Quarantine overflow is backed up (verified) before it leaves the main payload.
    let quarantine = data.quarantine;
    if (quarantine.length > MAX_QUARANTINE) {
      const overflow = quarantine.slice(0, quarantine.length - MAX_QUARANTINE);
      if (!setVerified(s, `${QUARANTINE_BACKUP_PREFIX}${now()}`, JSON.stringify(overflow)))
        return { status: 'failed', error: 'backup-failed' };
      quarantine = quarantine.slice(-MAX_QUARANTINE);
    }
    try {
      s.setItem(
        STORAGE_KEY,
        JSON.stringify({
          ...data,
          quarantine,
          meta: { ...data.meta, appVersion, updatedAt: now() },
        }),
      );
      return { status: 'saved' };
    } catch (err) {
      return { status: 'failed', error: errorKind(err) };
    }
  };

  /** Current readable state for queries (corrupted → salvaged view, flagged as failed). */
  const load = (): { data: RecordSchemaV2; error: StorageErrorKind | null } => {
    const r = read();
    if (r.kind === 'ok') return { data: r.data, error: null };
    if (r.kind === 'corrupted') return { data: r.salvage, error: 'corrupted' };
    return { data: empty(), error: r.error };
  };

  const outcome = <T>(value: T, error: StorageErrorKind | null): LoadOutcome<T> =>
    error === null ? { status: 'ok', value } : { status: 'failed', error, value };

  return {
    save(record: GameRecord): SaveOutcome {
      if (record.isDebug === true) return { status: 'skipped-debug' };
      if (!validateRecord(record).ok) return { status: 'failed', error: 'invalid-record' };

      const current = read();
      let data: RecordSchemaV2;
      if (current.kind === 'ok') data = current.data;
      else if (current.kind === 'corrupted') {
        const s = storage();
        if ('error' in s) return { status: 'failed', error: s.error };
        if (!setVerified(s, `${CORRUPTED_BACKUP_PREFIX}${now()}`, current.raw))
          return { status: 'failed', error: 'backup-failed' }; // original stays untouched
        data = current.salvage;
      } else return { status: 'failed', error: current.error };

      if (
        data.recentSessionIds.includes(record.sessionId) ||
        data.records.some((r) => r.sessionId === record.sessionId)
      )
        return { status: 'duplicate' };

      return write({
        ...data,
        records: [record, ...data.records].slice(0, MAX_RECORDS),
        lifetimeStats: addToLifetime(data.lifetimeStats, record),
        rulesetBests: Object.assign(createRulesetDictionary(), data.rulesetBests, {
          [record.rulesetVersion]: addToRulesetBest(
            ownEntry(data.rulesetBests, record.rulesetVersion),
            record,
          ),
        }),
        recentSessionIds: [record.sessionId, ...data.recentSessionIds].slice(0, MAX_LEDGER_IDS),
      });
    },

    list() {
      const { data, error } = load();
      return outcome<readonly GameRecord[]>(data.records, error);
    },

    lifetimeStats() {
      const { data, error } = load();
      return outcome(data.lifetimeStats, error);
    },

    personalBest(rulesetVersion: string) {
      const { data, error } = load();
      return outcome(ownEntry(data.rulesetBests, rulesetVersion) ?? null, error);
    },

    rulesetBests() {
      const { data, error } = load();
      return outcome<readonly RulesetBest[]>(Object.values(data.rulesetBests), error);
    },
  };
}

/** Keeps the first occurrence of each session id (input is newest first). */
function dedupe(records: readonly GameRecord[]): GameRecord[] {
  const seen = new Set<string>();
  return records.filter((r) => (seen.has(r.sessionId) ? false : (seen.add(r.sessionId), true)));
}

function defaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage; // may throw SecurityError — handled by callers
}

export { EMPTY_LIFETIME_STATS };
