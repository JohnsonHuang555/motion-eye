/**
 * Phase 2C Review Fixes — local data management.
 *
 *   P2-01  clearing the practice scope also forgets the in-memory PracticeConfig fallback (no reload).
 *   P2-02  export reports an explicit outcome: success (possibly empty) · partial (player confirms) ·
 *          failed (no file, never "success"); unreadable data is never exported as "no data".
 *   P2-03  practice history backups use collision-resistant keys.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PRACTICE_CONFIG, validatePracticeConfig } from '@/features/game/domain/practice';
import type { PracticeSummary } from '@/features/game/domain/practice-summary';
import {
  CORRUPTED_BACKUP_PREFIX,
  createLocalStorageRepository,
  STORAGE_KEY,
} from '@/features/game/infrastructure/storage/local-storage-repository';
import {
  createPracticeRepository,
  PRACTICE_CONFIG_KEY,
  PRACTICE_HISTORY_BACKUP_PREFIX,
  PRACTICE_HISTORY_KEY,
  resetPracticeConfigMemory,
} from '@/features/game/infrastructure/storage/practice-repository';
import { isBackupKey } from '@/features/game/infrastructure/storage/backup-key';
import { DEFAULT_SETTINGS, SETTINGS_KEY, writeSettings } from '@/features/settings/settings-model';
import { FullMemoryStorage } from '@/testing/full-storage';
import { buildExport, clearLocalData, type DataStorage } from '../local-data';

const custom = validatePracticeConfig({ ...DEFAULT_PRACTICE_CONFIG, digits: 6, roundLimit: 50 });

const summary = (i: number): PracticeSummary => ({
  version: 1,
  id: `p${i}`,
  startedAt: 1000 * i,
  completedAt: 1000 * i + 500,
  config: DEFAULT_PRACTICE_CONFIG,
  rounds: 10,
  correct: 6,
  wrong: 3,
  timeouts: 1,
  accuracy: 0.6,
  maxStreak: 4,
  averageResponseMs: 1234,
  submitted: 9,
  effectiveMs: 60_000,
  pausedMs: 0,
  endedBy: 'limit',
});

const record = (id: string) => ({
  sessionId: id,
  rulesetVersion: 'gbs-0.1',
  contentType: 'number' as const,
  mode: 'classic' as const,
  seed: 1,
  isDebug: false,
  finalScore: 500,
  correctCount: 3,
  wrongCount: 3,
  timeoutCount: 0,
  totalAnswered: 6,
  accuracy: 0.5,
  highestPassedLevel: 2,
  reachedLevel: 2,
  maxCombo: 2,
  fastestSuccessfulBaseDurationMs: 2060,
  actualTravelDurationMs: 2300,
  gameDurationMs: 30_000,
  startedAt: 1,
  completedAt: 30_001,
});

function store() {
  const s = new FullMemoryStorage();
  createLocalStorageRepository({ getStorage: () => s }).save(record('c1'));
  createPracticeRepository({ getStorage: () => s }).save(summary(1));
  writeSettings(s, { ...DEFAULT_SETTINGS, soundEnabled: true });
  s.setItem('other-app:token', 'keep-me');
  return s;
}

afterEach(() => resetPracticeConfigMemory());

// ───────────────────────────────────────────── P2-01 ─────────────────────────────────────────────

describe('P2-01 — clearing practice data also clears the in-memory PracticeConfig', () => {
  it('clear practice → default config in the same page lifecycle (storage blocked while saving)', () => {
    const s = store();
    let blocked = true;
    const repo = createPracticeRepository({ getStorage: () => (blocked ? null : s) });
    repo.saveConfig(custom); // storage blocked → kept in memory only
    expect(repo.loadConfig()).toEqual(custom);
    blocked = false;
    expect(clearLocalData(['practice'], () => s).ok).toBe(true);
    expect(repo.loadConfig()).toEqual(DEFAULT_PRACTICE_CONFIG);
    // a second instance (client-side navigation creates new ones) sees the same
    expect(createPracticeRepository({ getStorage: () => s }).loadConfig()).toEqual(
      DEFAULT_PRACTICE_CONFIG,
    );
  });

  it('clear practice with a stored config → default, and nothing is written back', () => {
    const s = store();
    const repo = createPracticeRepository({ getStorage: () => s });
    repo.saveConfig(custom);
    clearLocalData(['practice'], () => s);
    expect(s.getItem(PRACTICE_CONFIG_KEY)).toBeNull();
    expect(repo.loadConfig()).toEqual(DEFAULT_PRACTICE_CONFIG);
    expect(s.getItem(PRACTICE_CONFIG_KEY)).toBeNull(); // reading never re-persists the old config
  });

  it('clear all → default config', () => {
    const s = store();
    const repo = createPracticeRepository({ getStorage: () => s });
    repo.saveConfig(custom);
    clearLocalData(['classic', 'practice', 'tutorial', 'settings'], () => s);
    expect(repo.loadConfig()).toEqual(DEFAULT_PRACTICE_CONFIG);
  });

  it.each([
    ['classic', ['classic']],
    ['settings (reset settings)', ['settings']],
    ['tutorial', ['tutorial']],
  ] as const)('clear %s keeps the practice config', (_, scopes) => {
    const s = store();
    const repo = createPracticeRepository({ getStorage: () => s });
    repo.saveConfig(custom);
    clearLocalData(scopes, () => s);
    expect(repo.loadConfig()).toEqual(custom);
    expect(s.getItem(PRACTICE_CONFIG_KEY)).not.toBeNull();
  });

  it('storage unavailable → reported as failed; the memory fallback is cleared and still works', () => {
    const repo = createPracticeRepository({ getStorage: () => null });
    repo.saveConfig(custom);
    const r = clearLocalData(['practice'], () => null);
    expect(r).toEqual({ ok: false, removed: [], failed: ['storage-unavailable'] });
    expect(repo.loadConfig()).toEqual(DEFAULT_PRACTICE_CONFIG);
    repo.saveConfig(custom);
    expect(repo.loadConfig()).toEqual(custom); // the fallback keeps working afterwards
  });

  it('remove failure → not reported as cleared; the stored config is still what loads', () => {
    const s = store();
    const repo = createPracticeRepository({ getStorage: () => s });
    repo.saveConfig(custom);
    const failing: DataStorage = {
      getItem: (k) => s.getItem(k),
      setItem: (k, v) => s.setItem(k, v),
      key: (i) => s.key(i),
      get length() {
        return s.length;
      },
      removeItem: (k) => {
        if (k === PRACTICE_CONFIG_KEY) throw new Error('locked');
        s.removeItem(k);
      },
    };
    const r = clearLocalData(['practice'], () => failing);
    expect(r.ok).toBe(false);
    expect(r.failed).toContain(PRACTICE_CONFIG_KEY);
    expect(repo.loadConfig()).toEqual(custom);
  });
});

// ───────────────────────────────────────────── P2-02 ─────────────────────────────────────────────

describe('P2-02 — export outcome', () => {
  const at = () => new Date('2026-12-01T03:00:00Z');

  it('complete data → success, marked local-unverified, no foreign keys, no backups', () => {
    const s = store();
    s.setItem(`${CORRUPTED_BACKUP_PREFIX}1:abc`, '{"secret-backup":1}');
    const o = buildExport(() => s, at);
    expect(o).toMatchObject({ status: 'success', empty: false });
    if (o.status !== 'success') throw new Error();
    expect(o.data).toMatchObject({
      verification: 'local-unverified',
      scope: 'game-data-export',
      completeness: 'complete',
    });
    const json = JSON.stringify(o.data);
    expect(json).not.toContain('keep-me');
    expect(json).not.toContain('secret-backup');
    expect(json).not.toContain('isDebug":true');
  });

  it('no data at all → success + empty (settings defaults), not a failure', () => {
    const o = buildExport(() => new FullMemoryStorage(), at);
    expect(o).toMatchObject({ status: 'success', empty: true });
    if (o.status !== 'success') throw new Error();
    expect(o.data.classic.records).toEqual([]);
    expect(o.data.practice.history).toEqual([]);
    expect(o.data.settings).toEqual(DEFAULT_SETTINGS);
  });

  it('storage unavailable → failed (never an empty "successful" backup)', () => {
    expect(buildExport(() => null, at)).toEqual({
      status: 'failed',
      issues: [{ block: 'storage', kind: 'unavailable' }],
    });
    expect(
      buildExport(() => {
        throw new DOMException('no', 'SecurityError');
      }, at).status,
    ).toBe('failed');
  });

  it('getItem throws for every key → failed, nothing exported', () => {
    const throwing: DataStorage = {
      getItem: () => {
        throw new DOMException('denied', 'SecurityError');
      },
      setItem: () => undefined,
      removeItem: () => undefined,
      key: () => null,
      length: 0,
    };
    const o = buildExport(() => throwing, at);
    expect(o.status).toBe('failed');
    if (o.status !== 'failed') throw new Error();
    expect(o.issues.map((i) => i.block).sort()).toEqual(['classic', 'practice', 'settings']);
  });

  it('broken Classic JSON → partial: classic marked, practice + settings exported', () => {
    const s = store();
    s.setItem(STORAGE_KEY, '{"version":2,"records":[');
    const o = buildExport(() => s, at);
    expect(o).toMatchObject({
      status: 'partial',
      issues: [{ block: 'classic', kind: 'parse-error' }],
    });
    if (o.status !== 'partial') throw new Error();
    expect(o.data.completeness).toBe('partial');
    expect(o.data.issues).toEqual(o.issues);
    expect(o.data.classic.records).toBeNull(); // not [] — unknown is not empty
    expect(o.data.practice.history).toHaveLength(1);
    expect(s.getItem(STORAGE_KEY)).toBe('{"version":2,"records":['); // export never writes
  });

  it('broken practice JSON → partial', () => {
    const s = store();
    s.setItem(PRACTICE_HISTORY_KEY, 'nope');
    const o = buildExport(() => s, at);
    expect(o).toMatchObject({
      status: 'partial',
      issues: [{ block: 'practice', kind: 'invalid' }],
    });
  });

  it('settings unreadable → partial (not silently replaced by defaults)', () => {
    const s = store();
    s.setItem(SETTINGS_KEY, '{oops');
    const o = buildExport(() => s, at);
    expect(o).toMatchObject({
      status: 'partial',
      issues: [{ block: 'settings', kind: 'parse-error' }],
    });
    if (o.status !== 'partial') throw new Error();
    expect(o.data.settings).toBeNull();
  });

  it('a newer (unsupported) schema → partial with unsupported-schema', () => {
    const s = store();
    s.setItem(STORAGE_KEY, JSON.stringify({ version: 99 }));
    s.setItem(PRACTICE_HISTORY_KEY, JSON.stringify({ version: 9, sessions: [] }));
    const o = buildExport(() => s, at);
    expect(o).toMatchObject({
      status: 'partial',
      issues: [
        { block: 'classic', kind: 'unsupported-schema' },
        { block: 'practice', kind: 'unsupported-schema' },
      ],
    });
  });

  it('a partially recovered Classic payload → partial-recovery, validated data exported', () => {
    const s = store();
    const p = JSON.parse(s.getItem(STORAGE_KEY)!);
    s.setItem(STORAGE_KEY, JSON.stringify({ ...p, recentSessionIds: 'x' }));
    const o = buildExport(() => s, at);
    expect(o).toMatchObject({
      status: 'partial',
      issues: [{ block: 'classic', kind: 'partial-recovery' }],
    });
    if (o.status !== 'partial') throw new Error();
    expect(o.data.classic.records).toHaveLength(1);
  });

  it('a failed export leaves every key exactly as it was', () => {
    const s = store();
    s.setItem(STORAGE_KEY, '{broken');
    s.setItem(PRACTICE_HISTORY_KEY, '{broken');
    s.setItem(SETTINGS_KEY, '{broken');
    const before = new Map(s.data);
    expect(buildExport(() => s, at).status).toBe('failed');
    expect(new Map(s.data)).toEqual(before);
  });
});

// ───────────────────────────────────────────── P2-03 ─────────────────────────────────────────────

describe('P2-03 — practice history backups never collide', () => {
  it('two recoveries in the same millisecond keep both raw values', () => {
    const s = new FullMemoryStorage();
    let n = 0;
    const repo = createPracticeRepository({
      getStorage: () => s,
      now: () => 42,
      randomId: () => `r${++n}`,
    });
    s.setItem(PRACTICE_HISTORY_KEY, '{first');
    expect(repo.save(summary(1)).status).toBe('saved');
    s.setItem(PRACTICE_HISTORY_KEY, '{second');
    expect(repo.save(summary(2)).status).toBe('saved');
    const keys = [...s.data.keys()].filter((k) => k.startsWith(PRACTICE_HISTORY_BACKUP_PREFIX));
    expect(keys).toHaveLength(2);
    expect(keys.every((k) => isBackupKey(k, PRACTICE_HISTORY_BACKUP_PREFIX))).toBe(true);
    expect(keys.map((k) => s.getItem(k)).sort()).toEqual(['{first', '{second']);
  });

  it('clear practice removes new-format and legacy backups; Classic backups stay', () => {
    const s = store();
    s.setItem(`${PRACTICE_HISTORY_BACKUP_PREFIX}1`, 'legacy');
    s.setItem(`${PRACTICE_HISTORY_BACKUP_PREFIX}2:uuid`, 'new');
    s.setItem(`${CORRUPTED_BACKUP_PREFIX}3:uuid`, 'classic');
    clearLocalData(['practice'], () => s);
    expect([...s.data.keys()].some((k) => k.startsWith(PRACTICE_HISTORY_BACKUP_PREFIX))).toBe(
      false,
    );
    expect(s.getItem(`${CORRUPTED_BACKUP_PREFIX}3:uuid`)).toBe('classic');
    clearLocalData(['classic'], () => s);
    expect(s.getItem(`${CORRUPTED_BACKUP_PREFIX}3:uuid`)).toBeNull();
    expect(s.getItem('other-app:token')).toBe('keep-me');
  });
});
