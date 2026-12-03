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
 * - Recovery (Phase 2C, TD-03) — block by block. Every block of a V2 payload (records, lifetimeStats,
 *   rulesetBests entries, ledger, quarantine, meta) is validated on its own; valid blocks that agree with
 *   each other are KEPT. Nothing is ever summed and no lost run is invented:
 *     · invalid records → quarantine (as before);
 *     · lifetime stats invalid, or behind the surviving records → the larger of the stored totals and
 *       the totals rebuilt from the surviving records (a lower bound), best values lifted with `max`
 *       only — flagged incomplete;
 *     · a missing / invalid ruleset best → rebuilt from that ruleset's surviving records (lower bound) —
 *       flagged incomplete; a stored best beaten by a surviving record is lifted to that record;
 *     · ledger / quarantine / meta invalid → rebuilt (ledger from records), raw value kept in the backup;
 *     · lifetime and bests disagree (games) → both kept as they are, flagged (`stats-mismatch`).
 *   States: `ok` (complete) · `partial` (recovered, see `issues`) · `unrecoverable` (unreadable JSON /
 *   structure: nothing can be trusted) · `unsupported` (newer schema: read-only).
 *   Before any recovered payload is written the raw value is copied to `motion-eye:records:corrupted:<ts>`
 *   and read back; if that backup fails nothing is overwritten (`backup-failed`). The written payload
 *   carries `meta.recovery` (when, state, issues, backup key) so the UI can say the data was recovered and
 *   may be incomplete; a later read of that payload is `ok`.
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
import { createBackupKey, defaultBackupId, type IdGenerator, isBackupKey } from './backup-key';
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

/** Kept in `meta` after an automatic recovery (Schema V2 compatible: optional field). */
export interface RecoveryNote {
  readonly at: number;
  readonly state: 'partial' | 'unrecoverable';
  /** Union of every issue found by this AND earlier recoveries (never cleared by a later save). */
  readonly issues: readonly RecoveryIssue[];
  readonly backupKey: string;
}

export const RECOVERY_ISSUES = [
  'records',
  'lifetimeStats',
  'rulesetBests',
  'ledger',
  'quarantine',
  'meta',
  /** A stored recovery note could not be validated: what it said is unknown (Review P1-01). */
  'recovery-note',
  'stats-mismatch',
  /** Stored statistics contradict each other in a way that cannot be repaired safely (P1-02). */
  'stats-conflict',
  'unreadable',
] as const;
export type RecoveryIssue = (typeof RECOVERY_ISSUES)[number];

/** Issues that mean career statistics may be lower than before. */
const INCOMPLETE_ISSUES: ReadonlySet<RecoveryIssue> = new Set<RecoveryIssue>([
  'lifetimeStats',
  'rulesetBests',
  'stats-mismatch',
  'stats-conflict',
  'recovery-note',
  'unreadable',
  'records',
]);
const isIncomplete = (issues: readonly RecoveryIssue[]) =>
  issues.some((i) => INCOMPLETE_ISSUES.has(i));
/** Only these may be "acknowledged" by a (validated) earlier note so they are not re-flagged. */
const ACKNOWLEDGEABLE: ReadonlySet<RecoveryIssue> = new Set<RecoveryIssue>([
  'stats-mismatch',
  'stats-conflict',
]);

export type StorageHealth =
  | {
      readonly state: 'ok';
      readonly lastRecovery: RecoveryNote | null;
      /** An earlier recovery may have lost career statistics (kept until local data is cleared). */
      readonly incomplete: boolean;
    }
  | {
      readonly state: 'partial' | 'unrecoverable';
      readonly issues: readonly RecoveryIssue[];
      readonly incomplete: boolean;
    }
  | { readonly state: 'unsupported' | 'unavailable' | 'error'; readonly error: StorageErrorKind };

export interface RecordSchemaV2 {
  readonly version: 2;
  readonly meta: {
    readonly appVersion: string;
    readonly updatedAt: number;
    readonly migratedFrom?: 1;
    readonly recovery?: RecoveryNote;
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
  /** Random part of backup keys (P2-03); injectable for tests. */
  readonly randomId?: IdGenerator;
}

type ReadResult =
  | { kind: 'ok'; data: RecordSchemaV2; dirty: boolean }
  | {
      kind: 'corrupted';
      raw: string;
      salvage: RecordSchemaV2;
      state: 'partial' | 'unrecoverable';
      issues: RecoveryIssue[];
    }
  | { kind: 'error'; error: StorageErrorKind };

/**
 * Everything a page needs from ONE read of the payload (Phase 2D-1): one `getItem`, one parse, one
 * runtime validation, one recovery evaluation. Never writes. Another tab writing between two separate
 * queries can therefore never mix two payload versions in one view.
 */
export interface RecordSnapshot {
  readonly health: StorageHealth;
  readonly records: readonly GameRecord[];
  readonly lifetimeStats: LifetimeStats;
  readonly rulesetBests: readonly RulesetBest[];
  /** Read error of the classic payload (`null` when the payload was fully valid). */
  readonly error: StorageErrorKind | null;
  /** The validated recovery note of the payload, if any (also while a new recovery is pending). */
  readonly recoveryNote: RecoveryNote | null;
}

/** Repository + diagnostics used by Profile / Settings (Phase 2C). */
export interface LocalRecordRepository extends RecordRepository {
  health(): StorageHealth;
  snapshot(): RecordSnapshot;
}

function errorKind(err: unknown): StorageErrorKind {
  const name = (err as { name?: unknown } | null)?.name;
  const code = (err as { code?: unknown } | null)?.code;
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22)
    return 'quota-exceeded';
  if (name === 'SecurityError') return 'unavailable';
  return 'unknown';
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
/** A JSON object (not an array). */
const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  isObject(v) && !Array.isArray(v);
const MAX_EPOCH_MS = 8.64e15;
const isEpoch = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_EPOCH_MS;
const isSessionId = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 128;
const MAX_REASON_LENGTH = 2000;
const own = (o: Record<string, unknown>, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** Runtime validation of a stored recovery note (never trusted by type assertion — Review P1-01). */
export function validateRecoveryNote(v: unknown): RecoveryNote | null {
  if (!isPlainObject(v)) return null;
  const { at, state, issues, backupKey } = v;
  if (!isEpoch(at)) return null;
  if (state !== 'partial' && state !== 'unrecoverable') return null;
  if (!Array.isArray(issues) || issues.length > RECOVERY_ISSUES.length) return null;
  if (!issues.every((i) => (RECOVERY_ISSUES as readonly unknown[]).includes(i))) return null;
  if (new Set(issues).size !== issues.length) return null;
  if (!isBackupKey(backupKey, CORRUPTED_BACKUP_PREFIX)) return null;
  return { at, state, issues: issues as RecoveryIssue[], backupKey };
}

type Meta = RecordSchemaV2['meta'];

/**
 * Runtime validation of `meta`. Every field is checked on its own; invalid fields are rebuilt
 * (`damaged`), a valid recovery note is kept, an invalid one is dropped (`noteDamaged`).
 */
export function validateMeta(
  v: unknown,
  fallback: { appVersion: string; updatedAt: number },
): { meta: Meta; damaged: boolean; noteDamaged: boolean } {
  if (!isPlainObject(v)) return { meta: { ...fallback }, damaged: true, noteDamaged: false };
  const appOk =
    typeof v.appVersion === 'string' && v.appVersion.length > 0 && v.appVersion.length <= 64;
  const updatedOk = isEpoch(v.updatedAt);
  const migratedOk = !own(v, 'migratedFrom') || v.migratedFrom === 1;
  let recovery: RecoveryNote | null = null;
  let noteDamaged = false;
  if (own(v, 'recovery')) {
    recovery = validateRecoveryNote(v.recovery);
    noteDamaged = recovery === null;
  }
  const meta: Meta = {
    appVersion: appOk ? (v.appVersion as string) : fallback.appVersion,
    updatedAt: updatedOk ? (v.updatedAt as number) : fallback.updatedAt,
    ...(migratedOk && v.migratedFrom === 1 ? { migratedFrom: 1 as const } : {}),
    ...(recovery ? { recovery } : {}),
  };
  return { meta, damaged: !appOk || !updatedOk || !migratedOk || noteDamaged, noteDamaged };
}

/** Runtime validation of one quarantine entry. */
export function validateQuarantinedEntry(v: unknown): QuarantinedEntry | null {
  if (!isPlainObject(v)) return null;
  if (typeof v.reason !== 'string' || v.reason.length > MAX_REASON_LENGTH) return null;
  if (!isEpoch(v.at) || !own(v, 'value')) return null;
  return { reason: v.reason, at: v.at, value: v.value };
}

/** The ledger is valid when it is an array of ≤ 1000 unique, well-formed session ids. */
export function isValidLedger(v: unknown): v is string[] {
  return (
    Array.isArray(v) &&
    v.length <= MAX_LEDGER_IDS &&
    v.every(isSessionId) &&
    new Set(v).size === v.length
  );
}

export function createLocalStorageRepository(
  optionsOrGetStorage: RepositoryOptions | (() => StorageLike | null) = {},
): LocalRecordRepository {
  const options: RepositoryOptions =
    typeof optionsOrGetStorage === 'function'
      ? { getStorage: optionsOrGetStorage }
      : optionsOrGetStorage;
  const getStorage = options.getStorage ?? defaultStorage;
  const appVersion = options.appVersion ?? '0.0.0';
  const now = options.now ?? (() => Date.now());
  const randomId = options.randomId ?? defaultBackupId;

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
      return unreadable(raw);
    }
    if (!isObject(parsed)) return unreadable(raw);
    const { version } = parsed;
    if (typeof version === 'number' && Number.isInteger(version) && version > SCHEMA_VERSION)
      return { kind: 'error', error: 'unknown-version' };

    const at = now();
    if (version === 1) {
      if (!Array.isArray(parsed.records)) return unreadable(raw);
      const { valid, quarantined } = sift(parsed.records, at);
      const migrated = empty(valid, quarantined.slice(0, MAX_QUARANTINE));
      if (quarantined.length > MAX_QUARANTINE)
        return { kind: 'corrupted', raw, salvage: migrated, state: 'partial', issues: ['records'] }; // too much invalid data: back up first
      return {
        kind: 'ok',
        data: { ...migrated, meta: { ...migrated.meta, migratedFrom: 1 } },
        dirty: true,
      };
    }
    if (version !== 2) return unreadable(raw);
    return readV2(parsed, raw, at);
  };

  const unreadable = (raw: string): ReadResult => ({
    kind: 'corrupted',
    raw,
    salvage: empty(),
    state: 'unrecoverable',
    issues: ['unreadable'],
  });

  /**
   * Block-by-block validation and recovery of a V2 payload (TD-03, Review P1-01 / P1-02).
   * Every block is runtime-validated; the de-duplicated valid records are the provable lower bound
   * of the career statistics and of every ruleset best.
   */
  const readV2 = (parsed: Record<string, unknown>, raw: string, at: number): ReadResult => {
    const issues = new Set<RecoveryIssue>();
    const metaV = validateMeta(parsed.meta, { appVersion, updatedAt: at });
    if (metaV.damaged) issues.add('meta');
    if (metaV.noteDamaged) issues.add('recovery-note');
    const meta = metaV.meta;
    // Only a VALIDATED note may acknowledge an earlier, already reported inconsistency.
    const acknowledged = new Set<RecoveryIssue>(
      (meta.recovery?.issues ?? []).filter((i) => ACKNOWLEDGEABLE.has(i)),
    );
    const flag = (issue: RecoveryIssue) => {
      if (!acknowledged.has(issue)) issues.add(issue);
    };

    // Records: invalid entries are quarantined; a missing block means no records survived.
    const recordsRaw = Array.isArray(parsed.records) ? parsed.records : null;
    if (!recordsRaw) issues.add('records');
    const { valid, quarantined } = sift(recordsRaw ?? [], at);
    const proven = dedupe(valid); // lower bound for every statistic (all valid, unique records)
    const records = proven.slice(0, MAX_RECORDS); // retention limit

    // Ruleset bests: keep every valid entry; each is lifted to what its surviving records prove.
    const rulesetBests = createRulesetDictionary();
    if (isPlainObject(parsed.rulesetBests)) {
      for (const key of Object.keys(parsed.rulesetBests)) {
        const b = validateRulesetBest(
          Object.getOwnPropertyDescriptor(parsed.rulesetBests, key)?.value,
        );
        if (b.ok && b.value.rulesetVersion === key) rulesetBests[key] = b.value;
        else issues.add('rulesetBests');
      }
    } else issues.add('rulesetBests');
    const byRuleset = new Map<string, GameRecord[]>();
    for (const r of proven) {
      const list = byRuleset.get(r.rulesetVersion);
      if (list) list.push(r);
      else byRuleset.set(r.rulesetVersion, [r]);
    }
    const bySession = new Map(proven.map((r) => [r.sessionId, r]));
    for (const [ruleset, rs] of byRuleset) {
      const rebuilt = aggregate(rs).rulesetBests[ruleset];
      if (!rebuilt) continue;
      const stored = ownEntry(rulesetBests, ruleset);
      if (!stored) {
        rulesetBests[ruleset] = rebuilt; // lower bound from surviving records
        issues.add('rulesetBests');
      } else if (bestBehind(stored, rebuilt)) {
        rulesetBests[ruleset] = liftBest(stored, rebuilt);
        issues.add('rulesetBests');
      }
    }
    // A best that names a surviving session must agree with that session's record.
    for (const best of Object.values(rulesetBests)) {
      const r = bySession.get(best.bestScoreSessionId);
      if (
        r &&
        (r.rulesetVersion !== best.rulesetVersion ||
          r.finalScore !== best.bestScore ||
          r.completedAt !== best.bestScoreAt)
      )
        flag('stats-conflict'); // kept as stored: which side is right cannot be proven
    }

    // Lifetime statistics: valid → lifted to the proven lower bound (never summed).
    const lifetimeV = validateLifetimeStats(parsed.lifetimeStats);
    const fromRecords = aggregate(proven).lifetime;
    const bests = Object.values(rulesetBests);
    const rec = reconcileLifetime(lifetimeV.ok ? lifetimeV.value : null, fromRecords, bests);
    if (!lifetimeV.ok || rec.lifted) issues.add('lifetimeStats');
    if (rec.conflict) flag('stats-conflict');
    const lifetime = rec.value;
    const bestGames = bests.reduce((n, b) => n + b.games, 0);
    if (bestGames !== lifetime.totalGames) flag('stats-mismatch');

    // Ledger: rebuilt from the records plus every still-valid stored id (idempotency kept).
    let ledger: string[];
    if (isValidLedger(parsed.recentSessionIds)) ledger = parsed.recentSessionIds;
    else {
      issues.add('ledger');
      const storedIds = Array.isArray(parsed.recentSessionIds)
        ? parsed.recentSessionIds.filter(isSessionId)
        : [];
      ledger = [...new Set([...records.map((r) => r.sessionId), ...storedIds])].slice(
        0,
        MAX_LEDGER_IDS,
      );
    }

    // Quarantine: valid entries kept, invalid ones dropped (the raw value stays in the backup).
    const storedQuarantine: QuarantinedEntry[] = [];
    if (Array.isArray(parsed.quarantine)) {
      for (const e of parsed.quarantine) {
        const q = validateQuarantinedEntry(e);
        if (q) storedQuarantine.push(q);
        else issues.add('quarantine');
      }
    } else issues.add('quarantine');

    const data: RecordSchemaV2 = {
      version: 2,
      meta,
      records,
      lifetimeStats: lifetime,
      rulesetBests,
      recentSessionIds: ledger,
      quarantine: [...storedQuarantine, ...quarantined],
    };
    if (issues.size > 0)
      return { kind: 'corrupted', raw, salvage: data, state: 'partial', issues: [...issues] };
    return {
      kind: 'ok',
      data,
      dirty: quarantined.length > 0 || records.length !== (recordsRaw?.length ?? 0),
    };
  };

  /** Writes `value` under a fresh backup key and reads it back; `null` if that is not possible. */
  const backup = (s: StorageLike, prefix: string, value: string): string | null => {
    const key = createBackupKey(prefix, now(), randomId, (k) => s.getItem(k) !== null);
    if (key === null) return null;
    return setVerified(s, key, value) ? key : null;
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
      if (backup(s, QUARANTINE_BACKUP_PREFIX, JSON.stringify(overflow)) === null)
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
    // (Recovered views are shown read-only until the next successful save writes them.)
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
        let backupKey: string | null;
        try {
          backupKey = backup(s, CORRUPTED_BACKUP_PREFIX, current.raw);
        } catch {
          backupKey = null;
        }
        if (backupKey === null) return { status: 'failed', error: 'backup-failed' }; // original untouched
        // Earlier findings are merged, never dropped: a new save does not restore lost history.
        const previous = current.salvage.meta.recovery?.issues ?? [];
        const issues = RECOVERY_ISSUES.filter(
          (i) => previous.includes(i) || current.issues.includes(i),
        );
        data = {
          ...current.salvage,
          meta: {
            ...current.salvage.meta,
            recovery: { at: now(), state: current.state, issues, backupKey },
          },
        };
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

    health(): StorageHealth {
      return healthOf(read());
    },

    snapshot(): RecordSnapshot {
      const r = read();
      const data = r.kind === 'ok' ? r.data : r.kind === 'corrupted' ? r.salvage : empty();
      return {
        health: healthOf(r),
        records: data.records,
        lifetimeStats: data.lifetimeStats,
        rulesetBests: Object.values(data.rulesetBests),
        error: r.kind === 'ok' ? null : r.kind === 'corrupted' ? 'corrupted' : r.error,
        recoveryNote: data.meta.recovery ?? null,
      };
    },
  };

  function healthOf(r: ReadResult): StorageHealth {
    if (r.kind === 'ok') {
      const note = r.data.meta.recovery ?? null;
      return {
        state: 'ok',
        lastRecovery: note,
        incomplete: note ? isIncomplete(note.issues) : false,
      };
    }
    if (r.kind === 'corrupted')
      return {
        state: r.state,
        issues: r.issues,
        incomplete: isIncomplete([...r.issues, ...(r.salvage.meta.recovery?.issues ?? [])]),
      };
    if (r.error === 'unknown-version') return { state: 'unsupported', error: r.error };
    if (r.error === 'unavailable') return { state: 'unavailable', error: r.error };
    return { state: 'error', error: r.error };
  }
}

/** `true` when the surviving records prove more than the stored best on ANY field. */
function bestBehind(stored: RulesetBest, rebuilt: RulesetBest): boolean {
  return (
    rebuilt.games > stored.games ||
    rebuilt.bestScore > stored.bestScore ||
    rebuilt.highestPassedLevel > stored.highestPassedLevel ||
    rebuilt.maxCombo > stored.maxCombo ||
    minNullable(stored.fastestSuccessfulBaseDurationMs, rebuilt.fastestSuccessfulBaseDurationMs) !==
      stored.fastestSuccessfulBaseDurationMs
  );
}

/** A stored best lifted by its surviving records (max / min per field — never a sum). */
function liftBest(stored: RulesetBest, rebuilt: RulesetBest): RulesetBest {
  const better = rebuilt.bestScore > stored.bestScore;
  return {
    ...stored,
    games: Math.max(stored.games, rebuilt.games),
    bestScore: better ? rebuilt.bestScore : stored.bestScore,
    bestScoreSessionId: better ? rebuilt.bestScoreSessionId : stored.bestScoreSessionId,
    bestScoreAt: better ? rebuilt.bestScoreAt : stored.bestScoreAt,
    highestPassedLevel: Math.max(stored.highestPassedLevel, rebuilt.highestPassedLevel),
    maxCombo: Math.max(stored.maxCombo, rebuilt.maxCombo),
    fastestSuccessfulBaseDurationMs: minNullable(
      stored.fastestSuccessfulBaseDurationMs,
      rebuilt.fastestSuccessfulBaseDurationMs,
    ),
  };
}

/**
 * Cross-block consistency of the career statistics (Review P1-02).
 *
 * `stored` (if valid) and `proven` (aggregated from the de-duplicated surviving records) are both
 * LOWER bounds of the true career; they may overlap, so they are never added:
 *   · counters (games, correct, wrong, timeouts, playtime) → the larger of the two, per counter;
 *     `totalAnswered` is not taken from either side but kept equal to correct + wrong (definition);
 *   · best values → max (score, level, combo) / min (fastest); dates → earliest first, latest last;
 *   · ruleset bests lift the best values only (their game counts are compared separately).
 * With two self-consistent inputs this keeps every invariant (timeout ≤ wrong, combo ≤ correct …).
 * A best value that the counters cannot hold (e.g. a ruleset combo above every known correct answer)
 * is NOT forced in — the stored value is kept and `conflict` is reported. The result is re-validated;
 * if it ever failed validation the stored value would be kept unchanged (conflict).
 */
export function reconcileLifetime(
  stored: LifetimeStats | null,
  proven: LifetimeStats,
  bests: readonly RulesetBest[],
): { value: LifetimeStats; lifted: boolean; conflict: boolean } {
  const base = stored ?? proven;
  const other = stored ? proven : base;
  const games = Math.max(base.totalGames, other.totalGames);
  if (games === 0) return { value: base, lifted: false, conflict: false }; // nothing proven
  const correct = Math.max(base.totalCorrect, other.totalCorrect);
  const wrong = Math.max(base.totalWrong, other.totalWrong);
  let conflict = false;
  let combo = Math.max(base.maxCombo, other.maxCombo);
  let fastest = minNullable(
    base.fastestSuccessfulBaseDurationMs,
    other.fastestSuccessfulBaseDurationMs,
  );
  let bestScore = Math.max(base.bestScore, other.bestScore);
  let highest = Math.max(base.highestPassedLevel, other.highestPassedLevel);
  for (const b of bests) {
    bestScore = Math.max(bestScore, b.bestScore);
    highest = Math.max(highest, b.highestPassedLevel);
    if (b.maxCombo <= correct) combo = Math.max(combo, b.maxCombo);
    else conflict = true;
    if (b.fastestSuccessfulBaseDurationMs !== null) {
      if (correct > 0) fastest = minNullable(fastest, b.fastestSuccessfulBaseDurationMs);
      else conflict = true;
    }
  }
  const value: LifetimeStats = {
    totalGames: games,
    totalCorrect: correct,
    totalWrong: wrong,
    totalTimeout: Math.max(base.totalTimeout, other.totalTimeout),
    totalAnswered: correct + wrong,
    totalPlaytimeMs: Math.max(base.totalPlaytimeMs, other.totalPlaytimeMs),
    bestScore,
    highestPassedLevel: highest,
    maxCombo: combo,
    fastestSuccessfulBaseDurationMs: fastest,
    firstCompletedAt: minNullable(base.firstCompletedAt, other.firstCompletedAt),
    lastCompletedAt: maxNullable(base.lastCompletedAt, other.lastCompletedAt),
  };
  if (!validateLifetimeStats(value).ok) return { value: base, lifted: false, conflict: true };
  const lifted = (Object.keys(value) as (keyof LifetimeStats)[]).some((k) => value[k] !== base[k]);
  return { value, lifted, conflict };
}

const minNullable = (a: number | null, b: number | null) =>
  a === null ? b : b === null ? a : Math.min(a, b);
const maxNullable = (a: number | null, b: number | null) =>
  a === null ? b : b === null ? a : Math.max(a, b);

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
