/**
 * Practice storage (Phase 2C) — completely separate from Classic records.
 *
 *   motion-eye:practice:config   { version: 1, config }            last used PracticeConfig
 *   motion-eye:practice:history  { version: 1, sessions[≤100] }    practice summaries, newest first
 *
 * Never reads or writes `motion-eye:records`, lifetime stats or ruleset bests. Summaries hold aggregate
 * numbers only (no per-question answers). A damaged history is backed up (verified) before it is
 * replaced; a newer schema version is read-only.
 */
import {
  DEFAULT_PRACTICE_CONFIG,
  validatePracticeConfig,
  type PracticeConfig,
} from '../../domain/practice';
import { validatePracticeSummary, type PracticeSummary } from '../../domain/practice-summary';
import type { LoadOutcome, SaveOutcome, StorageErrorKind } from '../../domain/types';
import { createBackupKey, defaultBackupId, type IdGenerator } from './backup-key';
import type { StorageLike } from './local-storage-repository';

export const PRACTICE_CONFIG_KEY = 'motion-eye:practice:config';
export const PRACTICE_HISTORY_KEY = 'motion-eye:practice:history';
export const PRACTICE_HISTORY_BACKUP_PREFIX = `${PRACTICE_HISTORY_KEY}:corrupted:`;
export const PRACTICE_SCHEMA_VERSION = 1;
export const MAX_PRACTICE_SESSIONS = 100;

export interface PracticeRepository {
  loadConfig(): PracticeConfig;
  saveConfig(config: PracticeConfig): boolean;
  save(summary: PracticeSummary): SaveOutcome;
  list(): LoadOutcome<readonly PracticeSummary[]>;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** In-memory fallback so a session can still be configured when storage is blocked. */
let memoryConfig: PracticeConfig | null = null;

export function createPracticeRepository(
  options: {
    getStorage?: () => StorageLike | null;
    now?: () => number;
    randomId?: IdGenerator;
  } = {},
): PracticeRepository {
  const getStorage =
    options.getStorage ?? (() => (typeof window === 'undefined' ? null : window.localStorage));
  const now = options.now ?? (() => Date.now());
  const randomId = options.randomId ?? defaultBackupId;
  const storage = (): StorageLike | null => {
    try {
      return getStorage();
    } catch {
      return null;
    }
  };

  type Read =
    | { kind: 'ok'; sessions: PracticeSummary[] }
    | { kind: 'corrupted'; raw: string; sessions: PracticeSummary[] }
    | { kind: 'error'; error: StorageErrorKind };

  const read = (): Read => {
    const s = storage();
    if (!s) return { kind: 'error', error: 'unavailable' };
    let raw: string | null;
    try {
      raw = s.getItem(PRACTICE_HISTORY_KEY);
    } catch {
      return { kind: 'error', error: 'unavailable' };
    }
    if (raw === null) return { kind: 'ok', sessions: [] };
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { kind: 'corrupted', raw, sessions: [] };
    }
    if (!isObject(parsed)) return { kind: 'corrupted', raw, sessions: [] };
    if (typeof parsed.version === 'number' && parsed.version > PRACTICE_SCHEMA_VERSION)
      return { kind: 'error', error: 'unknown-version' };
    if (parsed.version !== PRACTICE_SCHEMA_VERSION || !Array.isArray(parsed.sessions))
      return { kind: 'corrupted', raw, sessions: [] };
    const sessions: PracticeSummary[] = [];
    let invalid = 0;
    for (const e of parsed.sessions) {
      const v = validatePracticeSummary(e);
      if (v) sessions.push(v);
      else invalid += 1;
    }
    return invalid > 0 ? { kind: 'corrupted', raw, sessions } : { kind: 'ok', sessions };
  };

  return {
    /**
     * Phase 2D-1 (cross-tab): storage is the source of truth whenever it can be read.
     *   key absent (never saved, or removed by "clear" in ANY tab) → default — never a stale memory copy
     *   key present but unparsable / invalid → validated default fields
     *   storage unavailable or the read throws → the in-memory fallback (this tab's last setup)
     */
    loadConfig() {
      const s = storage();
      if (!s) return memoryConfig ?? DEFAULT_PRACTICE_CONFIG;
      let raw: string | null;
      try {
        raw = s.getItem(PRACTICE_CONFIG_KEY);
      } catch {
        return memoryConfig ?? DEFAULT_PRACTICE_CONFIG;
      }
      if (raw === null) return DEFAULT_PRACTICE_CONFIG;
      try {
        const parsed: unknown = JSON.parse(raw);
        if (isObject(parsed) && parsed.version === PRACTICE_SCHEMA_VERSION)
          return validatePracticeConfig(parsed.config);
      } catch {
        /* unparsable → default */
      }
      return DEFAULT_PRACTICE_CONFIG;
    },

    saveConfig(config) {
      const valid = validatePracticeConfig(config);
      memoryConfig = valid; // used only while storage cannot be read
      const s = storage();
      if (!s) return false;
      try {
        s.setItem(
          PRACTICE_CONFIG_KEY,
          JSON.stringify({ version: PRACTICE_SCHEMA_VERSION, config: valid }),
        );
        return true;
      } catch {
        return false;
      }
    },

    save(summary) {
      const valid = validatePracticeSummary(summary);
      if (!valid) return { status: 'failed', error: 'invalid-record' };
      const r = read();
      if (r.kind === 'error') return { status: 'failed', error: r.error };
      const s = storage();
      if (!s) return { status: 'failed', error: 'unavailable' };
      if (r.kind === 'corrupted') {
        try {
          const key = createBackupKey(
            PRACTICE_HISTORY_BACKUP_PREFIX,
            now(),
            randomId,
            (k) => s.getItem(k) !== null,
          );
          if (key === null) return { status: 'failed', error: 'backup-failed' };
          s.setItem(key, r.raw);
          if (s.getItem(key) !== r.raw) return { status: 'failed', error: 'backup-failed' };
        } catch {
          return { status: 'failed', error: 'backup-failed' };
        }
      }
      if (r.sessions.some((x) => x.id === valid.id)) return { status: 'duplicate' };
      try {
        s.setItem(
          PRACTICE_HISTORY_KEY,
          JSON.stringify({
            version: PRACTICE_SCHEMA_VERSION,
            sessions: [valid, ...r.sessions].slice(0, MAX_PRACTICE_SESSIONS),
          }),
        );
        return { status: 'saved' };
      } catch (err) {
        const name = (err as { name?: unknown } | null)?.name;
        return {
          status: 'failed',
          error: name === 'QuotaExceededError' ? 'quota-exceeded' : 'unknown',
        };
      }
    },

    list() {
      const r = read();
      if (r.kind === 'ok') return { status: 'ok', value: r.sessions };
      if (r.kind === 'corrupted')
        return { status: 'failed', error: 'corrupted', value: r.sessions };
      return { status: 'failed', error: r.error, value: [] };
    },
  };
}

/**
 * Forgets the in-memory fallback config of EVERY repository instance (module scope), so the next
 * `loadConfig()` returns what storage holds, or the default (Review P2-01). Called by local data
 * management when the practice scope is cleared; never writes anything.
 */
export function resetPracticeConfigMemory(): void {
  memoryConfig = null;
}

/** @deprecated test alias of {@link resetPracticeConfigMemory}. */
export const resetPracticeMemoryConfig = resetPracticeConfigMemory;
