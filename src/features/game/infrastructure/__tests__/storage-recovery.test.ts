/**
 * TD-03 (Phase 2C): block-level recovery of a damaged Schema V2 payload. Valid, mutually consistent
 * blocks are kept; nothing is summed or invented; the raw value is backed up (verified) before any
 * overwrite; unrecoverable / unsupported data is never destroyed.
 */
import { describe, expect, it } from 'vitest';
import {
  CORRUPTED_BACKUP_PREFIX,
  createLocalStorageRepository,
  type RecordSchemaV2,
  STORAGE_KEY,
} from '../storage/local-storage-repository';
import { MemoryStorage } from '../../testing/test-rig';
import type { GameRecord } from '../../domain/types';

const run = (i: number, o: Partial<GameRecord> = {}): GameRecord => ({
  sessionId: `s${i}`,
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
  startedAt: 1_000 + i * 100_000,
  completedAt: 31_000 + i * 100_000,
  ...o,
});

function setup() {
  const s = new MemoryStorage();
  let t = 5_000_000;
  const repo = createLocalStorageRepository({ getStorage: () => s, now: () => t++ });
  const payload = () => JSON.parse(s.getItem(STORAGE_KEY) ?? 'null') as RecordSchemaV2;
  const backups = () => [...s.data.keys()].filter((k) => k.startsWith(CORRUPTED_BACKUP_PREFIX));
  return { s, repo, payload, backups };
}

/** 250 runs (50 pruned from the recent list): career totals exist only in lifetimeStats. */
function seeded() {
  const x = setup();
  for (let i = 1; i <= 250; i++) x.repo.save(run(i, { finalScore: i === 3 ? 99_999 : 100 * i }));
  return x;
}

const write = (s: MemoryStorage, p: unknown) => s.setItem(STORAGE_KEY, JSON.stringify(p));

describe('TD-03 recovery — keeps valid blocks', () => {
  it('a broken record no longer resets anything: quarantined, statistics intact', () => {
    const { s, repo, payload } = seeded();
    const p = payload();
    write(s, { ...p, records: [{ broken: true }, ...p.records] });
    expect(repo.health()).toEqual({ state: 'ok', lastRecovery: null, incomplete: false });
    expect(repo.lifetimeStats()).toMatchObject({
      status: 'ok',
      value: { totalGames: 250, bestScore: 99_999 },
    });
  });

  it('valid lifetime stats survive when ledger + quarantine + meta are damaged', () => {
    const { s, repo, payload, backups } = seeded();
    const p = payload();
    write(s, { ...p, recentSessionIds: 'x', quarantine: 7, meta: null });
    expect(repo.health()).toMatchObject({
      state: 'partial',
      issues: expect.arrayContaining(['ledger', 'quarantine', 'meta']),
      incomplete: false,
    });
    expect(repo.lifetimeStats().value).toMatchObject({ totalGames: 250, bestScore: 99_999 });
    expect(repo.save(run(251)).status).toBe('saved');
    expect(backups()).toHaveLength(1);
    expect(repo.lifetimeStats()).toMatchObject({
      status: 'ok',
      value: { totalGames: 251, bestScore: 99_999 },
    });
    // Idempotency survives: the rebuilt ledger still knows the recent sessions.
    expect(repo.save(run(250)).status).toBe('duplicate');
  });

  it('ruleset bests valid, ledger corrupted → bests kept (never rebuilt lower)', () => {
    const { s, repo, payload } = seeded();
    const p = payload();
    write(s, { ...p, recentSessionIds: [1, 2, 3] });
    expect(repo.personalBest('gbs-0.1').value).toMatchObject({ bestScore: 99_999, games: 250 });
    repo.save(run(251));
    expect(repo.personalBest('gbs-0.1')).toMatchObject({
      status: 'ok',
      value: { bestScore: 99_999, games: 251 },
    });
  });

  it('lifetime stats damaged → rebuilt lower bound, lifted by valid bests, flagged incomplete', () => {
    const { s, repo, payload } = seeded();
    const p = payload();
    write(s, { ...p, lifetimeStats: { ...p.lifetimeStats, totalTimeout: 10_000 } });
    const h = repo.health();
    expect(h).toMatchObject({ state: 'partial', incomplete: true });
    const life = repo.lifetimeStats().value;
    expect(life.totalGames).toBe(200); // only the surviving records — no invented runs
    expect(life.bestScore).toBe(99_999); // proven by the valid ruleset best
    repo.save(run(251));
    expect(payload().meta.recovery).toMatchObject({
      state: 'partial',
      issues: expect.arrayContaining(['lifetimeStats', 'stats-mismatch']),
    });
    expect(repo.health()).toMatchObject({ state: 'ok', lastRecovery: { state: 'partial' } });
  });

  it('lifetime and ruleset bests disagree → both kept as stored (never added together)', () => {
    const { s, repo, payload } = seeded();
    const p = payload();
    const bests = { 'gbs-0.1': { ...p.rulesetBests['gbs-0.1']!, games: 240 } };
    write(s, { ...p, rulesetBests: bests });
    expect(repo.health()).toMatchObject({ state: 'partial', issues: ['stats-mismatch'] });
    expect(repo.lifetimeStats().value.totalGames).toBe(250);
    expect(repo.personalBest('gbs-0.1').value?.games).toBe(240);
    repo.save(run(251));
    expect(repo.lifetimeStats().value.totalGames).toBe(251);
    expect(repo.personalBest('gbs-0.1').value?.games).toBe(241);
    expect(repo.health().state).toBe('ok'); // acknowledged, not re-flagged on every read
  });

  it('a missing ruleset best is rebuilt from that ruleset’s records (lower bound)', () => {
    const { s, repo, payload } = setup();
    for (let i = 1; i <= 3; i++) repo.save(run(i, { rulesetVersion: 'gbs-0.0' }));
    repo.save(run(4));
    const p = payload();
    write(s, { ...p, rulesetBests: { 'gbs-0.1': p.rulesetBests['gbs-0.1'] } });
    expect(repo.personalBest('gbs-0.0').value).toMatchObject({ games: 3, bestScore: 300 });
    expect(repo.personalBest('gbs-0.1').value).toMatchObject({ games: 1, bestScore: 400 });
  });

  it('does not count a session twice across repeated recoveries / reads', () => {
    const { s, repo, payload, backups } = seeded();
    const p = payload();
    write(s, { ...p, recentSessionIds: null });
    for (let i = 0; i < 5; i++) repo.lifetimeStats();
    expect(backups()).toHaveLength(0); // reads never write
    repo.save(run(251));
    repo.save(run(252));
    expect(backups()).toHaveLength(1); // one recovery, one backup
    expect(repo.lifetimeStats().value.totalGames).toBe(252);
    expect(repo.save(run(252)).status).toBe('duplicate');
  });
});

describe('TD-03 recovery — never destructive', () => {
  it('backup failure (quota exceeded): nothing is overwritten', () => {
    const { s, repo, payload } = seeded();
    const p = payload();
    const damaged = JSON.stringify({ ...p, quarantine: 'x' });
    s.setItem(STORAGE_KEY, damaged);
    const original = s.setItem.bind(s);
    s.setItem = (k, v) => {
      if (k.startsWith(CORRUPTED_BACKUP_PREFIX))
        throw new DOMException('full', 'QuotaExceededError');
      original(k, v);
    };
    expect(repo.save(run(251))).toEqual({ status: 'failed', error: 'backup-failed' });
    expect(s.getItem(STORAGE_KEY)).toBe(damaged);
  });

  it('unreadable JSON is unrecoverable: original kept in a verified backup, state recorded', () => {
    const { s, repo, payload, backups } = setup();
    s.setItem(STORAGE_KEY, '{"version":2,"records":[');
    expect(repo.health()).toEqual({
      state: 'unrecoverable',
      issues: ['unreadable'],
      incomplete: true,
    });
    expect(repo.save(run(1)).status).toBe('saved');
    expect(s.getItem(backups()[0]!)).toBe('{"version":2,"records":[');
    expect(payload().meta.recovery).toMatchObject({
      state: 'unrecoverable',
      issues: ['unreadable'],
    });
  });

  it('an unknown (newer) schema version is never downgraded or deleted', () => {
    const { s, repo } = setup();
    const future = JSON.stringify({ version: 3, everything: 'new' });
    s.setItem(STORAGE_KEY, future);
    expect(repo.health()).toEqual({ state: 'unsupported', error: 'unknown-version' });
    expect(repo.save(run(1))).toEqual({ status: 'failed', error: 'unknown-version' });
    expect(s.getItem(STORAGE_KEY)).toBe(future);
  });

  it('keeps the original ruleset version of every record and best', () => {
    const { s, repo, payload } = setup();
    repo.save(run(1, { rulesetVersion: 'gbs-0.0' }));
    const p = payload();
    write(s, { ...p, quarantine: null });
    repo.save(run(2));
    expect(repo.list().value.map((r) => r.rulesetVersion)).toEqual(['gbs-0.1', 'gbs-0.0']);
    expect(Object.keys(payload().rulesetBests).sort()).toEqual(['gbs-0.0', 'gbs-0.1']);
  });

  it('unavailable storage reports health without throwing', () => {
    const repo = createLocalStorageRepository({
      getStorage: () => {
        throw new DOMException('no', 'SecurityError');
      },
    });
    expect(repo.health()).toEqual({ state: 'unavailable', error: 'unavailable' });
  });
});
