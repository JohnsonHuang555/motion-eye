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
  readonly issues: readonly RecoveryIssue[];
  readonly backupKey: string;
}

export type RecoveryIssue =
  | 'records'
  | 'lifetimeStats'
  | 'rulesetBests'
  | 'ledger'
  | 'quarantine'
  | 'meta'
  | 'stats-mismatch'
  | 'unreadable';

/** Issues that mean career statistics may be lower than before. */
const INCOMPLETE_ISSUES: ReadonlySet<RecoveryIssue> = new Set([
  'lifetimeStats',
  'rulesetBests',
  'stats-mismatch',
  'unreadable',
  'records',
]);

export type StorageHealth =
  | { readonly state: 'ok'; readonly lastRecovery: RecoveryNote | null }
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

/** Repository + diagnostics used by Profile / Settings (Phase 2C). */
export interface LocalRecordRepository extends RecordRepository {
  health(): StorageHealth;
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

  /** Block-by-block validation and recovery of a V2 payload (TD-03). */
  const readV2 = (parsed: Record<string, unknown>, raw: string, at: number): ReadResult => {
    const issues = new Set<RecoveryIssue>();
    const meta = isObject(parsed.meta) ? (parsed.meta as RecordSchemaV2['meta']) : null;
    if (!meta) issues.add('meta');
    const acknowledged = new Set(meta?.recovery?.issues ?? []);

    // Records: invalid entries are quarantined; a missing block means no records survived.
    const recordsRaw = Array.isArray(parsed.records) ? parsed.records : null;
    if (!recordsRaw) issues.add('records');
    const { valid, quarantined } = sift(recordsRaw ?? [], at);
    const records = dedupe(valid);

    // Ruleset bests: keep every valid entry; drop invalid ones (rebuilt below if records allow).
    const rulesetBests = createRulesetDictionary();
    if (isObject(parsed.rulesetBests)) {
      for (const key of Object.keys(parsed.rulesetBests)) {
        const b = validateRulesetBest(
          Object.getOwnPropertyDescriptor(parsed.rulesetBests, key)?.value,
        );
        if (b.ok && b.value.rulesetVersion === key) rulesetBests[key] = b.value;
        else issues.add('rulesetBests');
      }
    } else issues.add('rulesetBests');
    // Every ruleset that still has records must have a best at least as good as those records.
    const byRuleset = new Map<string, GameRecord[]>();
    for (const r of records)
      byRuleset.set(r.rulesetVersion, [...(byRuleset.get(r.rulesetVersion) ?? []), r]);
    for (const [ruleset, rs] of byRuleset) {
      const stored = ownEntry(rulesetBests, ruleset);
      const rebuilt = aggregate(rs).rulesetBests[ruleset];
      if (!rebuilt) continue;
      if (!stored) {
        rulesetBests[ruleset] = rebuilt; // lower bound from surviving records
        issues.add('rulesetBests');
      } else if (rebuilt.bestScore > stored.bestScore || rebuilt.games > stored.games) {
        rulesetBests[ruleset] = liftBest(stored, rebuilt);
        issues.add('rulesetBests');
      }
    }

    // Lifetime statistics: keep when valid and not behind the surviving records.
    const lifetimeV = validateLifetimeStats(parsed.lifetimeStats);
    const fromRecords = aggregate(records).lifetime;
    let lifetime: LifetimeStats;
    if (!lifetimeV.ok) {
      lifetime = liftLifetime(fromRecords, Object.values(rulesetBests));
      issues.add('lifetimeStats');
    } else {
      const stored = lifetimeV.value;
      const behind =
        records.length > stored.totalGames || records.some((r) => r.finalScore > stored.bestScore);
      if (behind) {
        // Two possibly overlapping histories are never added: take the larger, lift bests with max.
        const base = fromRecords.totalGames > stored.totalGames ? fromRecords : stored;
        lifetime = liftLifetime(base, Object.values(rulesetBests), records);
        issues.add('lifetimeStats');
      } else lifetime = stored;
    }
    const bestGames = Object.values(rulesetBests).reduce((n, b) => n + b.games, 0);
    if (bestGames !== lifetime.totalGames && !acknowledged.has('stats-mismatch'))
      issues.add('stats-mismatch');

    // Ledger and quarantine: rebuildable / disposable (the raw value stays in the backup).
    const ledgerOk =
      Array.isArray(parsed.recentSessionIds) &&
      parsed.recentSessionIds.every((id) => typeof id === 'string');
    if (!ledgerOk) issues.add('ledger');
    const ledger = ledgerOk
      ? (parsed.recentSessionIds as string[])
      : records.map((r) => r.sessionId).slice(0, MAX_LEDGER_IDS);
    const quarantineOk = Array.isArray(parsed.quarantine);
    if (!quarantineOk) issues.add('quarantine');

    const data: RecordSchemaV2 = {
      version: 2,
      meta: meta ?? { appVersion, updatedAt: at },
      records,
      lifetimeStats: lifetime,
      rulesetBests,
      recentSessionIds: ledger,
      quarantine: [
        ...(quarantineOk ? (parsed.quarantine as QuarantinedEntry[]) : []),
        ...quarantined,
      ],
    };
    if (issues.size > 0)
      return { kind: 'corrupted', raw, salvage: data, state: 'partial', issues: [...issues] };
    return {
      kind: 'ok',
      data,
      dirty: quarantined.length > 0 || records.length !== (recordsRaw?.length ?? 0),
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
        const backupKey = `${CORRUPTED_BACKUP_PREFIX}${now()}`;
        if (!setVerified(s, backupKey, current.raw))
          return { status: 'failed', error: 'backup-failed' }; // original stays untouched
        data = {
          ...current.salvage,
          meta: {
            ...current.salvage.meta,
            recovery: { at: now(), state: current.state, issues: current.issues, backupKey },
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
      const r = read();
      if (r.kind === 'ok') return { state: 'ok', lastRecovery: r.data.meta.recovery ?? null };
      if (r.kind === 'corrupted')
        return {
          state: r.state,
          issues: r.issues,
          incomplete: r.issues.some((i) => INCOMPLETE_ISSUES.has(i)),
        };
      if (r.error === 'unknown-version') return { state: 'unsupported', error: r.error };
      if (r.error === 'unavailable') return { state: 'unavailable', error: r.error };
      return { state: 'error', error: r.error };
    },
  };
}

/** A stored best lifted by a surviving record (max only — never a sum). */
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
 * Lifetime totals lifted to cover what the surviving data proves (best score, level, fastest time,
 * games): `max` / `min` per value, never a sum. Values that would break the statistics' invariants
 * (e.g. a max combo above the known correct answers) are left as they are.
 */
function liftLifetime(
  base: LifetimeStats,
  bests: readonly RulesetBest[],
  records: readonly GameRecord[] = [],
): LifetimeStats {
  let bestScore = base.bestScore;
  let highest = base.highestPassedLevel;
  let combo = base.maxCombo;
  let fastest = base.fastestSuccessfulBaseDurationMs;
  for (const x of [...bests, ...records]) {
    bestScore = Math.max(bestScore, 'bestScore' in x ? x.bestScore : x.finalScore);
    highest = Math.max(highest, x.highestPassedLevel);
    if (x.maxCombo <= base.totalCorrect) combo = Math.max(combo, x.maxCombo);
    if (base.totalCorrect > 0) fastest = minNullable(fastest, x.fastestSuccessfulBaseDurationMs);
  }
  if (base.totalGames === 0) return base; // nothing proven about career totals
  return {
    ...base,
    bestScore,
    highestPassedLevel: highest,
    maxCombo: combo,
    fastestSuccessfulBaseDurationMs: fastest,
  };
}

const minNullable = (a: number | null, b: number | null) =>
  a === null ? b : b === null ? a : Math.min(a, b);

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
