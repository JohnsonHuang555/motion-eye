/**
 * LocalStorage RecordRepository (versioned schema).
 *
 * Key `motion-eye:records`, value `{ "version": 1, "records": GameRecord[] }`.
 * - Parse errors / invalid shapes → reported as `corrupted`; the raw value is preserved under a
 *   backup key and never silently overwritten.
 * - Unknown (future) versions → read-only: saving is refused to avoid destroying newer data.
 * - Storage unavailable / quota exceeded → `failed` outcomes the UI can surface.
 * - Duplicate session ids → `duplicate` (idempotent save). Debug results → `skipped-debug`.
 */
import { RULESET_VERSION } from '../../domain/types';
import type {
  GameRecord,
  LoadOutcome,
  RecordRepository,
  SaveOutcome,
  StorageErrorKind,
} from '../../domain/types';

export const STORAGE_KEY = 'motion-eye:records';
export const SCHEMA_VERSION = 1;
export const MAX_RECORDS = 200;

/** Minimal Storage surface so tests can inject failing implementations. */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

interface SchemaV1 {
  version: 1;
  records: GameRecord[];
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isNullableNumber = (v: unknown): v is number | null => v === null || isFiniteNumber(v);

export function isGameRecord(v: unknown): v is GameRecord {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.sessionId === 'string' &&
    r.sessionId.length > 0 &&
    r.rulesetVersion === RULESET_VERSION &&
    r.contentType === 'number' &&
    r.mode === 'classic' &&
    r.isDebug === false &&
    isFiniteNumber(r.seed) &&
    isFiniteNumber(r.finalScore) &&
    isFiniteNumber(r.correctCount) &&
    isFiniteNumber(r.wrongCount) &&
    isFiniteNumber(r.timeoutCount) &&
    isFiniteNumber(r.totalAnswered) &&
    isFiniteNumber(r.accuracy) &&
    isFiniteNumber(r.highestPassedLevel) &&
    isFiniteNumber(r.reachedLevel) &&
    isFiniteNumber(r.maxCombo) &&
    isNullableNumber(r.fastestSuccessfulBaseDurationMs) &&
    isNullableNumber(r.actualTravelDurationMs) &&
    isFiniteNumber(r.gameDurationMs) &&
    isFiniteNumber(r.startedAt) &&
    isFiniteNumber(r.completedAt)
  );
}

type ReadResult = { kind: 'ok'; data: SchemaV1 } | { kind: 'error'; error: StorageErrorKind };

function errorKind(err: unknown): StorageErrorKind {
  if (typeof DOMException !== 'undefined' && err instanceof DOMException) {
    if (
      err.name === 'QuotaExceededError' ||
      err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err.code === 22
    )
      return 'quota-exceeded';
    if (err.name === 'SecurityError') return 'unavailable';
  }
  return 'unknown';
}

export function createLocalStorageRepository(
  getStorage: () => StorageLike | null = defaultStorage,
): RecordRepository {
  const read = (): ReadResult => {
    let storage: StorageLike | null;
    try {
      storage = getStorage();
    } catch {
      return { kind: 'error', error: 'unavailable' };
    }
    if (!storage) return { kind: 'error', error: 'unavailable' };
    let raw: string | null;
    try {
      raw = storage.getItem(STORAGE_KEY);
    } catch (err) {
      return {
        kind: 'error',
        error: errorKind(err) === 'unknown' ? 'unavailable' : errorKind(err),
      };
    }
    if (raw === null) return { kind: 'ok', data: { version: 1, records: [] } };
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { kind: 'error', error: 'corrupted' };
    }
    if (typeof parsed !== 'object' || parsed === null || !('version' in parsed))
      return { kind: 'error', error: 'corrupted' };
    const version = (parsed as { version: unknown }).version;
    if (version !== SCHEMA_VERSION)
      return {
        kind: 'error',
        error:
          typeof version === 'number' && version > SCHEMA_VERSION ? 'unknown-version' : 'corrupted',
      };
    const records = (parsed as { records?: unknown }).records;
    if (!Array.isArray(records)) return { kind: 'error', error: 'corrupted' };
    // Drop individual invalid entries rather than discarding the whole history.
    return { kind: 'ok', data: { version: 1, records: records.filter(isGameRecord) } };
  };

  const write = (data: SchemaV1): SaveOutcome => {
    try {
      const storage = getStorage();
      if (!storage) return { status: 'failed', error: 'unavailable' };
      storage.setItem(STORAGE_KEY, JSON.stringify(data));
      return { status: 'saved' };
    } catch (err) {
      return { status: 'failed', error: errorKind(err) };
    }
  };

  const backupCorrupted = () => {
    try {
      const storage = getStorage();
      const raw = storage?.getItem(STORAGE_KEY);
      if (storage && raw != null) storage.setItem(`${STORAGE_KEY}:corrupted:${Date.now()}`, raw);
    } catch {
      /* best effort */
    }
  };

  return {
    save(record: GameRecord): SaveOutcome {
      if (record.isDebug) return { status: 'skipped-debug' };
      if (!isGameRecord(record)) return { status: 'failed', error: 'invalid-record' };
      const current = read();
      let data: SchemaV1;
      if (current.kind === 'ok') data = current.data;
      else if (current.error === 'corrupted') {
        backupCorrupted();
        data = { version: 1, records: [] };
      } else return { status: 'failed', error: current.error };
      if (data.records.some((r) => r.sessionId === record.sessionId))
        return { status: 'duplicate' };
      const records = [record, ...data.records].slice(0, MAX_RECORDS);
      return write({ version: 1, records });
    },

    list(): LoadOutcome<readonly GameRecord[]> {
      const r = read();
      return r.kind === 'ok'
        ? { status: 'ok', value: r.data.records }
        : { status: 'failed', error: r.error, value: [] };
    },

    bestScore(): LoadOutcome<number> {
      const l = this.list();
      const best = l.value.reduce((m, r) => Math.max(m, r.finalScore), 0);
      return l.status === 'ok'
        ? { status: 'ok', value: best }
        : { status: 'failed', error: l.error, value: best };
    },
  };
}

function defaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage; // may throw SecurityError — handled by callers
}
