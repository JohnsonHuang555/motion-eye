/**
 * Phase 2D-1 (+ review, ADR-001) — export historical completeness, per-scope Clear All, export from one
 * database snapshot, practice config across
 * tabs (key absent vs unreadable vs invalid).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PRACTICE_CONFIG, validatePracticeConfig } from '@/features/game/domain/practice';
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
  createAppLocalDb,
  createGameDataStore,
} from '@/features/game/infrastructure/storage/local-db-repository';
import {
  faultyEngine,
  freshEngine,
  rawDocuments,
  type Faults,
} from '@/features/game/infrastructure/__tests__/storage-fixtures';
import type { GameRecord } from '@/features/game/domain/types';
import { FullMemoryStorage } from '@/testing/full-storage';
import { buildExport, buildExportCoordinated, clearLocalDataCoordinated } from '../local-data';
import { TUTORIAL_KEY } from '@/features/onboarding/tutorial-progress';
import { SETTINGS_KEY } from '@/features/settings/settings-model';
import { DATA_EPOCH_KEY } from '@/features/game/infrastructure/storage/data-epoch';
import { LEGACY_WRITE_SEQ_KEY } from '@/features/game/infrastructure/storage/local-db-repository';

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
    for (const k of [DATA_EPOCH_KEY, LEGACY_WRITE_SEQ_KEY])
      expect(JSON.stringify(o.data)).not.toContain(k);
  });
});

/** A game-data store on its own engine; `broken` = every transaction fails after opening. */
async function storeOn(engine: IDBFactory, faults: Faults = {}) {
  const live: Faults = {};
  const db = createAppLocalDb({
    getIndexedDB: () => faultyEngine(engine, live),
    getLegacyStorage: () => null,
  });
  const store = createGameDataStore({ db, notify: () => undefined });
  expect((await db.read(() => 1)).ok).toBe(true);
  Object.assign(live, faults);
  return store;
}

describe('Clear All per scope (P1-03): database part and localStorage part reported separately', () => {
  function local() {
    const s = new FullMemoryStorage();
    s.setItem(SETTINGS_KEY, '{"soundEnabled":false}');
    s.setItem(TUTORIAL_KEY, '{"done":true}');
    s.setItem(PRACTICE_CONFIG_KEY, '{"v":1}');
    s.setItem('other-app:token', 'keep');
    return s;
  }

  it('success: every scope cleared, game documents gone, foreign keys kept', async () => {
    const engine = freshEngine();
    const store = await storeOn(engine);
    await store.saveClassic(rec(1), store.openTicket('classic', 'r1'));
    const s = local();
    const r = await clearLocalDataCoordinated(['classic', 'practice', 'tutorial', 'settings'], {
      store,
      getStorage: () => s,
    });
    expect(r).toMatchObject({
      ok: true,
      failed: [],
      scopes: { classic: 'cleared', practice: 'cleared', tutorial: 'cleared', settings: 'cleared' },
    });
    expect((await rawDocuments(engine)).has(STORAGE_KEY)).toBe(false);
    expect([...s.data.keys()]).toEqual(['other-app:token']);
  });

  it('database clear fails: game scopes failed (data kept), preferences still cleared → partial', async () => {
    const engine = freshEngine();
    const healthy = await storeOn(engine);
    await healthy.saveClassic(rec(1), healthy.openTicket('classic', 'r1'));
    const before = await rawDocuments(engine);
    const store = await storeOn(engine, { abortAfterWriteSuccess: true });
    const s = local();
    const r = await clearLocalDataCoordinated(['classic', 'practice', 'tutorial', 'settings'], {
      store,
      getStorage: () => s,
    });
    expect(r.ok).toBe(false);
    expect(r.scopes).toEqual({
      classic: 'failed',
      practice: 'failed',
      tutorial: 'cleared',
      settings: 'cleared',
    });
    expect(await rawDocuments(engine)).toEqual(before); // nothing half-deleted
    expect(s.getItem(PRACTICE_CONFIG_KEY)).toBe('{"v":1}'); // the practice scope is kept whole
    expect(s.getItem(SETTINGS_KEY)).toBeNull();
  });

  it('localStorage unavailable: game data cleared, preferences reported failed (never "all cleared")', async () => {
    const engine = freshEngine();
    const store = await storeOn(engine);
    await store.saveClassic(rec(1), store.openTicket('classic', 'r1'));
    const r = await clearLocalDataCoordinated(['classic', 'practice', 'tutorial', 'settings'], {
      store,
      getStorage: () => null,
    });
    expect(r.scopes).toEqual({
      classic: 'cleared',
      practice: 'cleared',
      tutorial: 'failed',
      settings: 'failed',
    });
    expect([...r.failed].sort()).toEqual(['settings', 'tutorial']);
    expect((await rawDocuments(engine)).has(STORAGE_KEY)).toBe(false);
  });

  it('a single preference key that cannot be removed fails only its own scope', async () => {
    const engine = freshEngine();
    const store = await storeOn(engine);
    const s = local();
    const stubborn = Object.assign(Object.create(s) as FullMemoryStorage, {
      removeItem: (k: string) => {
        if (k === TUTORIAL_KEY) throw new DOMException('denied', 'SecurityError');
        s.removeItem(k);
      },
    });
    stubborn.data = s.data;
    const r = await clearLocalDataCoordinated(['classic', 'tutorial', 'settings'], {
      store,
      getStorage: () => stubborn,
    });
    expect(r.scopes).toEqual({ classic: 'cleared', tutorial: 'failed', settings: 'cleared' });
  });
});

describe('export (one readonly transaction for Classic + practice)', () => {
  it('database unreadable → failed (never an empty or settings-only "backup")', async () => {
    const engine = freshEngine();
    const store = await storeOn(engine, { readError: true });
    expect(
      await buildExportCoordinated({ store, getStorage: () => new FullMemoryStorage() }),
    ).toEqual({
      status: 'failed',
      issues: [{ block: 'storage', kind: 'unavailable' }],
    });
  });

  it('records from the database, settings from localStorage', async () => {
    const engine = freshEngine();
    const store = await storeOn(engine);
    await store.saveClassic(rec(1), store.openTicket('classic', 'r1'));
    const s = new FullMemoryStorage();
    s.setItem(SETTINGS_KEY, JSON.stringify({ version: 1, soundEnabled: false }));
    const out = await buildExportCoordinated({ store, getStorage: () => s });
    expect(out.status).toBe('success');
    if (out.status === 'success') {
      expect(out.data.classic.records).toHaveLength(1);
      expect(out.data.settings).toMatchObject({ soundEnabled: false });
    }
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
