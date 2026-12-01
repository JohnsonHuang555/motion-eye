/**
 * Phase 2D-1 — export historical completeness, coordinated clear / export, practice config across
 * tabs (key absent vs unreadable vs invalid).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PRACTICE_CONFIG, validatePracticeConfig } from '@/features/game/domain/practice';
import { DATA_EPOCH_KEY, readEpoch } from '@/features/game/infrastructure/storage/data-epoch';
import {
  createLocalStorageRepository,
  STORAGE_KEY,
} from '@/features/game/infrastructure/storage/local-storage-repository';
import {
  createPracticeRepository,
  PRACTICE_CONFIG_KEY,
  resetPracticeConfigMemory,
} from '@/features/game/infrastructure/storage/practice-repository';
import {
  createStorageLock,
  type LockManagerLike,
} from '@/features/game/infrastructure/storage/storage-lock';
import type { GameRecord } from '@/features/game/domain/types';
import { FullMemoryStorage } from '@/testing/full-storage';
import {
  buildExport,
  buildExportCoordinated,
  clearLocalDataCoordinated,
  COORDINATION_KEYS,
} from '../local-data';

const rec = (i: number): GameRecord => ({
  sessionId: `r${i}`,
  rulesetVersion: 'gbs-0.1',
  contentType: 'number',
  mode: 'classic',
  seed: 1,
  isDebug: false,
  finalScore: 100 * i,
  correctCount: 4,
  wrongCount: 3,
  timeoutCount: 1,
  totalAnswered: 7,
  accuracy: 4 / 7,
  highestPassedLevel: 2,
  reachedLevel: 3,
  maxCombo: 3,
  fastestSuccessfulBaseDurationMs: 2060,
  actualTravelDurationMs: 2300,
  gameDurationMs: 30_000,
  startedAt: i * 100_000,
  completedAt: i * 100_000 + 30_000,
});

afterEach(() => resetPracticeConfigMemory());

describe('export: historical data completeness', () => {
  function seeded() {
    const s = new FullMemoryStorage();
    const repo = createLocalStorageRepository({ getStorage: () => s });
    for (let i = 1; i <= 3; i++) repo.save(rec(i));
    return { s, repo };
  }
  const exportOf = (s: FullMemoryStorage) => {
    const o = buildExport(() => s);
    if (o.status === 'failed') throw new Error('failed');
    return o;
  };

  it('never recovered → complete export, complete history, no recovery summary', () => {
    const { s } = seeded();
    const o = exportOf(s);
    expect(o.status).toBe('success');
    expect(o.data).toMatchObject({
      completeness: 'complete',
      historicalDataStatus: 'complete',
      recovery: null,
    });
  });

  it('recovered earlier with lost stats (health ok + note) → complete export, history possibly incomplete — even after more games', () => {
    const { s, repo } = seeded();
    const p = JSON.parse(s.getItem(STORAGE_KEY)!);
    s.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...p,
        lifetimeStats: { ...p.lifetimeStats, totalCorrect: 1, totalAnswered: 10 },
      }),
    );
    repo.save(rec(4)); // recovery write
    for (let i = 5; i <= 8; i++) repo.save(rec(i)); // new games never clear the flag
    expect(repo.health()).toMatchObject({ state: 'ok', incomplete: true });
    const o = exportOf(s);
    expect(o.status).toBe('success'); // what exists now was exported completely
    expect(o.data.completeness).toBe('complete');
    expect(o.data.historicalDataStatus).toBe('possibly-incomplete');
    expect(o.data.recovery).toMatchObject({
      state: 'partial',
      issues: expect.arrayContaining(['lifetimeStats']),
    });
    expect(JSON.stringify(o.data)).not.toContain('backupKey'); // no pointers to raw damaged data
    expect(JSON.stringify(o.data)).not.toContain(':corrupted:');
  });

  it('a repair that lost nothing → history complete (recovery summary kept)', () => {
    const { s, repo } = seeded();
    const p = JSON.parse(s.getItem(STORAGE_KEY)!);
    s.setItem(STORAGE_KEY, JSON.stringify({ ...p, recentSessionIds: 'x' }));
    repo.save(rec(4));
    const o = exportOf(s);
    expect(o.data).toMatchObject({
      completeness: 'complete',
      historicalDataStatus: 'complete',
      recovery: { issues: ['ledger'] },
    });
  });

  it('damaged now → partial export AND possibly-incomplete history', () => {
    const { s } = seeded();
    const p = JSON.parse(s.getItem(STORAGE_KEY)!);
    s.setItem(STORAGE_KEY, JSON.stringify({ ...p, lifetimeStats: { broken: true } }));
    const o = exportOf(s);
    expect(o.status).toBe('partial');
    expect(o.data.historicalDataStatus).toBe('possibly-incomplete');
  });

  it('unreadable Classic data → history status unknown; still local-unverified, no foreign keys', () => {
    const { s } = seeded();
    s.setItem(STORAGE_KEY, '{nope');
    s.setItem('other-app', 'secret');
    const o = exportOf(s);
    expect(o.data).toMatchObject({
      historicalDataStatus: 'unknown',
      verification: 'local-unverified',
      scope: 'game-data-export',
    });
    expect(JSON.stringify(o.data)).not.toContain('secret');
    for (const k of COORDINATION_KEYS) expect(JSON.stringify(o.data)).not.toContain(k);
  });
});

/** Lock manager that is always busy (another tab never releases). */
const busy: LockManagerLike = {
  request: (_n, o) =>
    new Promise((_r, rej) =>
      o.signal.addEventListener('abort', () => rej(new DOMException('a', 'AbortError'))),
    ),
};

describe('coordinated clear / export', () => {
  it('clear bumps the scope epochs first and keeps the coordination marker', async () => {
    const s = new FullMemoryStorage();
    createLocalStorageRepository({ getStorage: () => s }).save(rec(1));
    const lock = createStorageLock({ getLocks: () => null, sequence: null });
    const r = await clearLocalDataCoordinated(['classic', 'practice', 'tutorial', 'settings'], {
      lock,
      getStorage: () => s,
    });
    expect(r.ok).toBe(true);
    expect(readEpoch(s, 'classic')).toBe(1);
    expect(readEpoch(s, 'practice')).toBe(1);
    expect(s.getItem(STORAGE_KEY)).toBeNull();
    expect([...s.data.keys()]).toEqual([DATA_EPOCH_KEY]);
  });

  it('lock not granted → clear reports failure and removes nothing; export reports busy', async () => {
    const s = new FullMemoryStorage();
    createLocalStorageRepository({ getStorage: () => s }).save(rec(1));
    const lock = createStorageLock({ getLocks: () => busy, timeoutMs: 20, sequence: null });
    expect(await clearLocalDataCoordinated(['classic'], { lock, getStorage: () => s })).toEqual({
      ok: false,
      removed: [],
      failed: ['lock-timeout'],
    });
    expect(s.getItem(STORAGE_KEY)).not.toBeNull();
    expect(await buildExportCoordinated({ lock, getStorage: () => s })).toEqual({
      status: 'failed',
      issues: [{ block: 'storage', kind: 'busy' }],
    });
  });
});

describe('practice config across tabs', () => {
  const custom = validatePracticeConfig({ ...DEFAULT_PRACTICE_CONFIG, digits: 7, roundLimit: 50 });

  it('key removed by another tab → default, never this tab’s stale memory copy', () => {
    const s = new FullMemoryStorage();
    const repo = createPracticeRepository({ getStorage: () => s });
    repo.saveConfig(custom);
    expect(repo.loadConfig()).toEqual(custom);
    s.removeItem(PRACTICE_CONFIG_KEY); // the other tab's clear (no in-memory reset in THIS tab)
    expect(repo.loadConfig()).toEqual(DEFAULT_PRACTICE_CONFIG);
  });

  it('storage unreadable → this tab’s memory fallback', () => {
    const s = new FullMemoryStorage();
    let fail = false;
    const repo = createPracticeRepository({
      getStorage: () => ({
        getItem: (k: string) => {
          if (fail) throw new DOMException('denied', 'SecurityError');
          return s.getItem(k);
        },
        setItem: (k: string, v: string) => s.setItem(k, v),
      }),
    });
    repo.saveConfig(custom);
    fail = true;
    expect(repo.loadConfig()).toEqual(custom);
    expect(createPracticeRepository({ getStorage: () => null }).loadConfig()).toEqual(custom);
  });

  it('present but invalid / unparsable → validated defaults (not memory)', () => {
    const s = new FullMemoryStorage();
    const repo = createPracticeRepository({ getStorage: () => s });
    repo.saveConfig(custom);
    s.setItem(PRACTICE_CONFIG_KEY, '{nope');
    expect(repo.loadConfig()).toEqual(DEFAULT_PRACTICE_CONFIG);
    s.setItem(PRACTICE_CONFIG_KEY, JSON.stringify({ version: 1, config: { digits: 'x' } }));
    expect(repo.loadConfig().digits).toBe(DEFAULT_PRACTICE_CONFIG.digits);
  });
});
