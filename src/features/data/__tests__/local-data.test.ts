/**
 * Phase 2C — practice storage, settings model and local data management (export / scoped clear).
 */
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PRACTICE_CONFIG, validatePracticeConfig } from '@/features/game/domain/practice';
import type { PracticeSummary } from '@/features/game/domain/practice-summary';
import {
  createLocalStorageRepository,
  STORAGE_KEY,
} from '@/features/game/infrastructure/storage/local-storage-repository';
import {
  createPracticeRepository,
  MAX_PRACTICE_SESSIONS,
  PRACTICE_CONFIG_KEY,
  PRACTICE_HISTORY_BACKUP_PREFIX,
  PRACTICE_HISTORY_KEY,
  resetPracticeMemoryConfig,
} from '@/features/game/infrastructure/storage/practice-repository';
import { TUTORIAL_KEY } from '@/features/onboarding/tutorial-progress';
import { DATA_EPOCH_KEY } from '@/features/game/infrastructure/storage/data-epoch';
import {
  DEFAULT_SETTINGS,
  readSettings,
  SETTINGS_KEY,
  validateSettings,
  writeSettings,
} from '@/features/settings/settings-model';
import { FullMemoryStorage } from '@/testing/full-storage';
import {
  buildExport,
  clearLocalData,
  DATA_CHANGED_EVENT,
  exportFileName,
  ownedKeysPresent,
} from '../local-data';

const summary = (i: number, o: Partial<PracticeSummary> = {}): PracticeSummary => ({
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
  ...o,
});

function classicRecord(id: string) {
  return {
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
  };
}

function fullStore() {
  const s = new FullMemoryStorage();
  createLocalStorageRepository({ getStorage: () => s }).save(classicRecord('c1'));
  createPracticeRepository({ getStorage: () => s }).save(summary(1));
  createPracticeRepository({ getStorage: () => s }).saveConfig(DEFAULT_PRACTICE_CONFIG);
  s.setItem(TUTORIAL_KEY, JSON.stringify({ version: 1, status: 'completed', at: 1 }));
  writeSettings(s, { ...DEFAULT_SETTINGS, soundEnabled: true });
  s.setItem(`${STORAGE_KEY}:corrupted:123`, '{bad');
  s.setItem('other-app:token', 'keep-me');
  s.setItem('motion-eyeball', 'not ours');
  return s;
}

describe('Practice repository (isolated from Classic)', () => {
  it('stores summaries newest first, bounded to 100, dedupes by id; never touches records', () => {
    const s = new FullMemoryStorage();
    const repo = createPracticeRepository({ getStorage: () => s });
    for (let i = 1; i <= MAX_PRACTICE_SESSIONS + 5; i++)
      expect(repo.save(summary(i)).status).toBe('saved');
    expect(repo.save(summary(105)).status).toBe('duplicate');
    const list = repo.list();
    expect(list.status).toBe('ok');
    expect(list.value).toHaveLength(MAX_PRACTICE_SESSIONS);
    expect(list.value[0]!.id).toBe('p105');
    expect(s.getItem(STORAGE_KEY)).toBeNull();
    expect(JSON.parse(s.getItem(PRACTICE_HISTORY_KEY)!).sessions[0]).not.toHaveProperty('answers');
  });

  it('rejects an inconsistent summary', () => {
    const repo = createPracticeRepository({ getStorage: () => new FullMemoryStorage() });
    expect(repo.save(summary(1, { correct: 99 }))).toEqual({
      status: 'failed',
      error: 'invalid-record',
    });
  });

  it('a damaged history is backed up (verified) before it is replaced; newer versions are read-only', () => {
    const s = new FullMemoryStorage();
    const repo = createPracticeRepository({
      getStorage: () => s,
      now: () => 42,
      randomId: () => 'id1',
    });
    s.setItem(PRACTICE_HISTORY_KEY, '{nope');
    expect(repo.list()).toMatchObject({ status: 'failed', error: 'corrupted', value: [] });
    expect(repo.save(summary(1)).status).toBe('saved');
    expect(s.getItem(`${PRACTICE_HISTORY_BACKUP_PREFIX}42:id1`)).toBe('{nope'); // P2-03 key format
    s.setItem(PRACTICE_HISTORY_KEY, JSON.stringify({ version: 9, sessions: [] }));
    expect(repo.save(summary(2))).toEqual({ status: 'failed', error: 'unknown-version' });
  });

  it('persists the last config (validated) and falls back to memory when storage is blocked', () => {
    const s = new FullMemoryStorage();
    const repo = createPracticeRepository({ getStorage: () => s });
    const c = validatePracticeConfig({ ...DEFAULT_PRACTICE_CONFIG, digits: 7, timer: 'off' });
    expect(repo.saveConfig(c)).toBe(true);
    expect(createPracticeRepository({ getStorage: () => s }).loadConfig()).toEqual(c);
    s.setItem(PRACTICE_CONFIG_KEY, JSON.stringify({ version: 1, config: { digits: 'x' } }));
    expect(repo.loadConfig().digits).toBe(DEFAULT_PRACTICE_CONFIG.digits);
    resetPracticeMemoryConfig();
    const blocked = createPracticeRepository({
      getStorage: () => {
        throw new DOMException('no', 'SecurityError');
      },
    });
    expect(blocked.saveConfig(c)).toBe(false);
    expect(blocked.loadConfig()).toEqual(c); // in-memory fallback
    resetPracticeMemoryConfig();
  });
});

describe('Settings model', () => {
  it('defaults: sound and haptics off, follow system motion, normal contrast', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      soundEnabled: false,
      hapticEnabled: false,
      reducedMotion: 'system',
      highContrast: false,
    });
    expect(readSettings(null)).toBe(DEFAULT_SETTINGS);
  });

  it('saves and reads back; bad fields fall back individually; wrong version → defaults', () => {
    const s = new FullMemoryStorage();
    writeSettings(s, { ...DEFAULT_SETTINGS, masterVolume: 0.25, highContrast: true });
    expect(readSettings(s)).toMatchObject({ masterVolume: 0.25, highContrast: true });
    expect(
      validateSettings({ version: 1, soundEnabled: 'yes', masterVolume: 7, reducedMotion: 'off' }),
    ).toMatchObject({ soundEnabled: false, masterVolume: 1, reducedMotion: 'system' });
    expect(validateSettings({ version: 2, soundEnabled: true })).toBe(DEFAULT_SETTINGS);
    s.setItem(SETTINGS_KEY, '{oops');
    expect(readSettings(s)).toBe(DEFAULT_SETTINGS);
  });

  it('storage failures never throw', () => {
    const bad = {
      getItem: () => {
        throw new Error('x');
      },
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
      removeItem: () => undefined,
    };
    expect(readSettings(bad)).toBe(DEFAULT_SETTINGS);
    expect(writeSettings(bad, DEFAULT_SETTINGS)).toBe(false);
  });
});

describe('Local data export', () => {
  it('contains the versioned, unverified data of Motion Eye only', () => {
    const s = fullStore();
    const outcome = buildExport(
      () => s,
      () => new Date('2026-12-01T03:00:00Z'),
    );
    expect(outcome).toMatchObject({ status: 'success', empty: false });
    if (outcome.status !== 'success') throw new Error('unreachable');
    const e = outcome.data;
    expect(e).toMatchObject({
      scope: 'game-data-export',
      completeness: 'complete',
      issues: [],
      exportSchemaVersion: 1,
      kind: 'motion-eye-local-data',
      verification: 'local-unverified',
      exportedAt: '2026-12-01T03:00:00.000Z',
      classic: { schemaVersion: 2, lifetimeStats: { totalGames: 1 } },
      settings: { soundEnabled: true },
    });
    expect(e.classic.records).toHaveLength(1);
    expect(Object.keys(e.classic.rulesetBests ?? {})).toEqual(['gbs-0.1']);
    expect(e.practice.history).toHaveLength(1);
    const json = JSON.stringify(e);
    expect(json).not.toContain('keep-me');
    expect(json).not.toContain('not ours');
    expect(json).not.toContain('corrupted');
    expect(json).not.toContain('cookie');
  });

  it('file name is motion-eye-export-YYYY-MM-DD.json (an export, not a system backup)', () => {
    expect(exportFileName(new Date(2026, 0, 5))).toBe('motion-eye-export-2026-01-05.json');
  });
});

describe('Local data clearing', () => {
  it.each([
    ['classic', [STORAGE_KEY, `${STORAGE_KEY}:corrupted:123`]],
    ['practice', [PRACTICE_HISTORY_KEY, PRACTICE_CONFIG_KEY]],
    ['tutorial', [TUTORIAL_KEY]],
    ['settings', [SETTINGS_KEY]],
  ] as const)('clear %s removes only its own keys', (scope, gone) => {
    const s = fullStore();
    const before = [...s.data.keys()];
    const r = clearLocalData([scope], () => s);
    expect(r.ok).toBe(true);
    expect([...r.removed].sort()).toEqual([...gone].sort());
    // Phase 2D-1: clearing records / practice leaves the data-epoch coordination marker.
    const marker = scope === 'classic' || scope === 'practice' ? [DATA_EPOCH_KEY] : [];
    expect([...s.data.keys()].sort()).toEqual(
      [...before.filter((k) => !gone.includes(k as never)), ...marker].sort(),
    );
    expect(s.getItem('other-app:token')).toBe('keep-me');
  });

  it('clear all removes every owned key (backups included) and nothing else', () => {
    const s = fullStore();
    const r = clearLocalData(['classic', 'practice', 'tutorial', 'settings'], () => s);
    expect(r.ok).toBe(true);
    // only foreign keys + the data-epoch coordination marker (not player data) remain
    expect([...s.data.keys()].sort()).toEqual([
      DATA_EPOCH_KEY,
      'motion-eyeball',
      'other-app:token',
    ]);
  });

  it('resetting settings keeps records, practice history and tutorial progress', () => {
    const s = fullStore();
    clearLocalData(['settings'], () => s);
    expect(readSettings(s)).toBe(DEFAULT_SETTINGS);
    expect(s.getItem(STORAGE_KEY)).not.toBeNull();
    expect(s.getItem(PRACTICE_HISTORY_KEY)).not.toBeNull();
    expect(s.getItem(TUTORIAL_KEY)).not.toBeNull();
  });

  it('reports keys that could not be removed and unavailable storage', () => {
    const s = fullStore();
    s.removeItem = vi.fn(() => {
      throw new Error('locked');
    });
    expect(clearLocalData(['classic'], () => s)).toMatchObject({
      ok: false,
      failed: expect.arrayContaining([STORAGE_KEY]),
    });
    expect(clearLocalData(['classic'], () => null)).toMatchObject({ ok: false });
  });

  it('notifies the page so Profile / Home / History update', () => {
    const s = fullStore();
    const seen = vi.fn();
    window.addEventListener(DATA_CHANGED_EVENT, seen);
    clearLocalData(['classic'], () => s);
    window.removeEventListener(DATA_CHANGED_EVENT, seen);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('owned keys never match a foreign key with a similar name', () => {
    const s = fullStore();
    expect(ownedKeysPresent(s, ['classic', 'practice', 'tutorial', 'settings'])).not.toContain(
      'motion-eyeball',
    );
  });
});
