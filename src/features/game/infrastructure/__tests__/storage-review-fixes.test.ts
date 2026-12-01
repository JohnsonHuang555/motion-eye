/**
 * Phase 2C Review Fixes — storage regression tests.
 *
 *   P1-01  runtime validation of every persisted block (meta, recovery note, quarantine, ledger …):
 *          damaged metadata must never make the recovering repository itself throw, and an
 *          unvalidated recovery note must never be trusted.
 *   P1-02  cross-block consistency: valid, de-duplicated records are a provable LOWER BOUND for the
 *          career statistics and every ruleset best (all fields, not only games / best score); the
 *          result keeps every domain invariant, nothing is summed or invented, and the "may be
 *          incomplete" state survives later saves.
 *   P2-03  recovery backup keys never collide (same millisecond) and legacy keys stay recognised.
 */
import { describe, expect, it } from 'vitest';
import {
  CORRUPTED_BACKUP_PREFIX,
  createLocalStorageRepository,
  QUARANTINE_BACKUP_PREFIX,
  type RecordSchemaV2,
  STORAGE_KEY,
} from '../storage/local-storage-repository';
import { createBackupKey, isBackupKey } from '../storage/backup-key';
import { MemoryStorage } from '../../testing/test-rig';
import { validateLifetimeStats } from '../../domain/records';
import type { GameRecord, LifetimeStats } from '../../domain/types';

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

function setup(opts: { now?: () => number; randomId?: () => string } = {}) {
  const s = new MemoryStorage();
  let t = 5_000_000;
  const repo = createLocalStorageRepository({
    getStorage: () => s,
    now: opts.now ?? (() => t++),
    ...(opts.randomId ? { randomId: opts.randomId } : {}),
  });
  const payload = () => JSON.parse(s.getItem(STORAGE_KEY) ?? 'null') as RecordSchemaV2;
  const backups = () => [...s.data.keys()].filter((k) => k.startsWith(CORRUPTED_BACKUP_PREFIX));
  const reopen = () => createLocalStorageRepository({ getStorage: () => s, now: () => t++ });
  return { s, repo, payload, backups, reopen };
}

/**
 * 250 runs; the recent list keeps s250…s51 (200). Career totals: 250 games, 1000 correct, 750 wrong,
 * 250 timeouts, 1750 answered; the surviving records prove 200 / 800 / 600 / 200 / 1400.
 */
function seeded(opts: Parameters<typeof setup>[0] = {}) {
  const x = setup(opts);
  for (let i = 1; i <= 250; i++) x.repo.save(run(i, { finalScore: i === 3 ? 99_999 : 100 * i }));
  return x;
}

const write = (s: MemoryStorage, p: unknown) => s.setItem(STORAGE_KEY, JSON.stringify(p));
const withLifetime = (p: RecordSchemaV2, o: Partial<LifetimeStats>) => ({
  ...p,
  lifetimeStats: { ...p.lifetimeStats, ...o },
});
const expectInvariants = (l: LifetimeStats) => expect(validateLifetimeStats(l).ok).toBe(true);

// ───────────────────────────────────────────── P1-01 ─────────────────────────────────────────────

describe('P1-01 — recovery metadata runtime validation', () => {
  const badMeta: [string, unknown][] = [
    ['null', null],
    ['an array', []],
    ['a number', 123],
    ['a string', 'invalid'],
    ['negative updatedAt', { appVersion: '0.2.0', updatedAt: -1 }],
    ['non-finite updatedAt', { appVersion: '0.2.0', updatedAt: 'yesterday' }],
    ['empty appVersion', { appVersion: '', updatedAt: 1 }],
    ['unknown migratedFrom', { appVersion: '0.2.0', updatedAt: 1, migratedFrom: 7 }],
  ];
  it.each(badMeta)('meta = %s → flagged, valid blocks kept, saving still works', (_, meta) => {
    const { s, repo, payload, backups } = seeded();
    write(s, { ...payload(), meta });
    const h = repo.health();
    expect(h).toMatchObject({ state: 'partial', issues: expect.arrayContaining(['meta']) });
    expect(repo.lifetimeStats().value).toMatchObject({ totalGames: 250, bestScore: 99_999 });
    expect(repo.list().value).toHaveLength(200);
    expect(repo.save(run(251)).status).toBe('saved');
    expect(backups()).toHaveLength(1);
    const m = payload().meta;
    expect(typeof m.appVersion).toBe('string');
    expect(m.updatedAt).toBeGreaterThanOrEqual(0);
    expect(repo.lifetimeStats()).toMatchObject({ status: 'ok', value: { totalGames: 251 } });
  });

  const badNotes: [string, unknown][] = [
    ['null', null],
    ['an array', []],
    [
      'issues = 123',
      { at: 1, state: 'partial', issues: 123, backupKey: `${CORRUPTED_BACKUP_PREFIX}1` },
    ],
    [
      'issues = {}',
      { at: 1, state: 'partial', issues: {}, backupKey: `${CORRUPTED_BACKUP_PREFIX}1` },
    ],
    [
      'issues = "invalid"',
      { at: 1, state: 'partial', issues: 'invalid', backupKey: `${CORRUPTED_BACKUP_PREFIX}1` },
    ],
    [
      'an unknown issue',
      {
        at: 1,
        state: 'partial',
        issues: ['ledger', 'hacked'],
        backupKey: `${CORRUPTED_BACKUP_PREFIX}1`,
      },
    ],
    [
      'an unknown state',
      { at: 1, state: 'fine', issues: [], backupKey: `${CORRUPTED_BACKUP_PREFIX}1` },
    ],
    [
      'a foreign backup key',
      { at: 1, state: 'partial', issues: [], backupKey: 'other-app:backup' },
    ],
    [
      'a negative time',
      { at: -5, state: 'partial', issues: [], backupKey: `${CORRUPTED_BACKUP_PREFIX}1` },
    ],
  ];
  it.each(badNotes)('recovery = %s → never throws, never trusted, flagged', (_, recovery) => {
    const { s, repo, payload } = seeded();
    const p = payload();
    write(s, { ...p, meta: { ...p.meta, recovery } });
    expect(() => repo.health()).not.toThrow();
    expect(() => repo.lifetimeStats()).not.toThrow();
    expect(repo.health()).toMatchObject({
      state: 'partial',
      issues: expect.arrayContaining(['meta', 'recovery-note']),
      incomplete: true, // whatever the lost note said cannot be known any more
    });
    expect(repo.lifetimeStats().value.totalGames).toBe(250);
    expect(() => repo.save(run(251))).not.toThrow();
    expect(repo.save(run(252)).status).toBe('saved');
    const note = payload().meta.recovery;
    expect(note?.issues).toEqual(expect.arrayContaining(['recovery-note']));
    expect(isBackupKey(note?.backupKey, CORRUPTED_BACKUP_PREFIX)).toBe(true);
  });

  it('an unvalidated note cannot acknowledge (hide) a real inconsistency', () => {
    const { s, repo, payload } = seeded();
    const p = payload();
    write(s, {
      ...p,
      rulesetBests: { 'gbs-0.1': { ...p.rulesetBests['gbs-0.1']!, games: 240 } },
      // looks like an acknowledgement, but the state is invalid → the whole note is untrusted
      meta: {
        ...p.meta,
        recovery: { at: 1, state: 'x', issues: ['stats-mismatch'], backupKey: 'k' },
      },
    });
    expect(repo.health()).toMatchObject({
      state: 'partial',
      issues: expect.arrayContaining(['stats-mismatch']),
    });
  });

  it('a valid note is kept and still acknowledges its own issues', () => {
    const { s, repo, payload } = seeded();
    const p = payload();
    const note = {
      at: 7,
      state: 'partial',
      issues: ['stats-mismatch'],
      backupKey: `${CORRUPTED_BACKUP_PREFIX}7`, // legacy key format stays valid
    };
    write(s, {
      ...p,
      rulesetBests: { 'gbs-0.1': { ...p.rulesetBests['gbs-0.1']!, games: 240 } },
      meta: { ...p.meta, recovery: note },
    });
    expect(repo.health()).toMatchObject({ state: 'ok', lastRecovery: note, incomplete: true });
  });

  it('quarantine with invalid entries → invalid entries dropped (raw kept in backup), valid kept', () => {
    const { s, repo, payload, backups } = seeded();
    const p = payload();
    const good = { reason: 'mode', at: 10, value: { mode: 'x' } };
    write(s, { ...p, quarantine: [good, 5, null, { reason: 3, at: 1, value: 1 }, { at: 1 }] });
    expect(repo.health()).toMatchObject({
      state: 'partial',
      issues: ['quarantine'],
      incomplete: false,
    });
    repo.save(run(251));
    expect(payload().quarantine).toEqual([good]);
    expect(JSON.parse(s.getItem(backups()[0]!)!).quarantine).toHaveLength(5);
  });

  const badLedgers: [string, (ids: string[]) => unknown][] = [
    ['an empty id', (ids) => ['', ...ids]],
    ['a non-string id', (ids) => [42, ...ids]],
    ['a too-long id', (ids) => ['x'.repeat(129), ...ids]],
    ['duplicate ids', (ids) => [ids[0], ...ids]],
    ['too many ids', (ids) => [...ids, ...Array.from({ length: 1001 }, (_, i) => `old${i}`)]],
  ];
  it.each(badLedgers)('ledger with %s → rebuilt, idempotency kept', (_, mutate) => {
    const { s, repo, payload } = seeded();
    const p = payload();
    write(s, { ...p, recentSessionIds: mutate([...p.recentSessionIds]) });
    expect(repo.health()).toMatchObject({
      state: 'partial',
      issues: ['ledger'],
      incomplete: false,
    });
    expect(repo.save(run(251)).status).toBe('saved');
    const ledger = payload().recentSessionIds;
    expect(new Set(ledger).size).toBe(ledger.length);
    expect(ledger.length).toBeLessThanOrEqual(1000);
    expect(ledger.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 128)).toBe(
      true,
    );
    expect(repo.save(run(250)).status).toBe('duplicate');
    expect(repo.save(run(5)).status).toBe('duplicate'); // older ids that were valid are still known
  });

  it('more records than the retention limit → trimmed to 200, statistics untouched', () => {
    const { s, repo, payload } = seeded();
    const p = payload();
    const extra = Array.from({ length: 30 }, (_, i) => run(1000 + i, { finalScore: 1 }));
    write(s, { ...p, records: [...p.records, ...extra] });
    expect(repo.list().value).toHaveLength(200);
    repo.save(run(251));
    expect(payload().records).toHaveLength(200);
    expect(repo.lifetimeStats().value.totalGames).toBe(251);
  });

  it('rulesetBests as an array is not a valid dictionary', () => {
    const { s, repo, payload } = seeded();
    write(s, { ...payload(), rulesetBests: [] });
    expect(repo.health()).toMatchObject({ issues: expect.arrayContaining(['rulesetBests']) });
    expect(repo.personalBest('gbs-0.1').value).toMatchObject({ games: 200 }); // lower bound
  });

  it('backup failure with damaged metadata → original value untouched', () => {
    const { s, repo, payload } = seeded();
    const damaged = JSON.stringify({ ...payload(), meta: { recovery: { issues: 123 } } });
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
});

// ───────────────────────────────────────────── P1-02 ─────────────────────────────────────────────

describe('P1-02 — career statistics are never behind the surviving records', () => {
  const cases: [string, Partial<LifetimeStats>, Partial<LifetimeStats>][] = [
    // [name, stored damage, expected result]
    [
      'totalCorrect behind (games + best score still fine)',
      { totalCorrect: 700, totalAnswered: 1450 },
      { totalGames: 250, totalCorrect: 800, totalWrong: 750, totalAnswered: 1550 },
    ],
    [
      'totalWrong behind',
      { totalWrong: 500, totalAnswered: 1500 },
      { totalCorrect: 1000, totalWrong: 600, totalAnswered: 1600, totalTimeout: 250 },
    ],
    ['totalTimeout behind', { totalTimeout: 100 }, { totalTimeout: 200, totalWrong: 750 }],
    [
      'totalAnswered behind (correct + wrong both behind)',
      { totalCorrect: 700, totalWrong: 500, totalAnswered: 1200, totalTimeout: 200 },
      { totalCorrect: 800, totalWrong: 600, totalAnswered: 1400 },
    ],
    ['totalPlaytimeMs behind', { totalPlaytimeMs: 1_000 }, { totalPlaytimeMs: 6_000_000 }],
    [
      'highestPassedLevel behind (same best score)',
      { highestPassedLevel: 1 },
      { highestPassedLevel: 2, bestScore: 99_999 },
    ],
    ['maxCombo behind (same best score)', { maxCombo: 1 }, { maxCombo: 3, bestScore: 99_999 }],
    [
      'fastest successful time behind (direction: min)',
      { fastestSuccessfulBaseDurationMs: 5_000 },
      { fastestSuccessfulBaseDurationMs: 2060 },
    ],
  ];
  it.each(cases)(
    '%s → lifted to the proven lower bound, invariants kept',
    (_, damage, expected) => {
      const { s, repo, payload } = seeded();
      write(s, withLifetime(payload(), damage));
      expect(repo.health()).toMatchObject({
        state: 'partial',
        issues: expect.arrayContaining(['lifetimeStats']),
        incomplete: true,
      });
      const life = repo.lifetimeStats().value;
      expect(life).toMatchObject({ totalGames: 250, bestScore: 99_999, ...expected });
      expectInvariants(life);
      // never a sum of two overlapping histories
      expect(life.totalGames).toBeLessThanOrEqual(250);
      expect(life.totalCorrect).toBeLessThanOrEqual(1000);
    },
  );

  it('first / last completed dates outside the surviving records are widened', () => {
    const { s, repo, payload } = seeded();
    const p = payload();
    const records = p.records;
    const newest = records[0]!.completedAt;
    const oldest = records[records.length - 1]!.completedAt;
    const mid = records[100]!.completedAt;
    write(s, withLifetime(p, { firstCompletedAt: mid, lastCompletedAt: mid }));
    const life = repo.lifetimeStats().value;
    expect(life.firstCompletedAt).toBe(oldest);
    expect(life.lastCompletedAt).toBe(newest);
    expectInvariants(life);
  });

  it('a stored best with valid games / score but lower level, combo and speed is lifted', () => {
    const { s, repo, payload } = seeded();
    const p = payload();
    const stored = p.rulesetBests['gbs-0.1']!;
    write(s, {
      ...p,
      rulesetBests: {
        'gbs-0.1': {
          ...stored,
          highestPassedLevel: 0,
          maxCombo: 1,
          fastestSuccessfulBaseDurationMs: 9_000,
        },
      },
    });
    expect(repo.health()).toMatchObject({ issues: expect.arrayContaining(['rulesetBests']) });
    expect(repo.personalBest('gbs-0.1').value).toEqual({
      ...stored, // games 250, best 99 999 (session s3) are kept: the records do not beat them
      highestPassedLevel: 2,
      maxCombo: 3,
      fastestSuccessfulBaseDurationMs: 2060,
    });
  });

  it('several rulesets are reconciled independently', () => {
    const { s, repo, payload } = setup();
    for (let i = 1; i <= 3; i++) repo.save(run(i, { rulesetVersion: 'gbs-0.0', maxCombo: i }));
    for (let i = 4; i <= 6; i++) repo.save(run(i));
    const p = payload();
    const old = p.rulesetBests['gbs-0.0']!;
    const cur = p.rulesetBests['gbs-0.1']!;
    write(s, { ...p, rulesetBests: { 'gbs-0.0': { ...old, maxCombo: 1 }, 'gbs-0.1': cur } });
    expect(repo.personalBest('gbs-0.0').value?.maxCombo).toBe(3);
    expect(repo.personalBest('gbs-0.1').value).toEqual(cur);
  });

  it('duplicate session ids in the records are never counted twice', () => {
    const { s, repo, payload } = setup();
    for (let i = 1; i <= 3; i++) repo.save(run(i));
    const p = payload();
    write(s, { ...p, records: [p.records[0], ...p.records, p.records[1]] });
    expect(repo.lifetimeStats().value).toEqual(p.lifetimeStats);
    expect(repo.personalBest('gbs-0.1').value).toEqual(p.rulesetBests['gbs-0.1']);
    expect(repo.health().state).toBe('ok');
  });

  it('a best value the career totals cannot hold is not forced in (no invariant broken)', () => {
    const { s, repo, payload } = setup();
    repo.save(run(1));
    const p = payload();
    // ruleset best claims a 50-combo, but the career only ever had 4 correct answers
    write(s, {
      ...p,
      rulesetBests: { 'gbs-0.1': { ...p.rulesetBests['gbs-0.1']!, maxCombo: 50 } },
    });
    expect(repo.health()).toMatchObject({
      state: 'partial',
      issues: expect.arrayContaining(['stats-conflict']),
      incomplete: true,
    });
    const life = repo.lifetimeStats().value;
    expect(life.maxCombo).toBe(3);
    expectInvariants(life);
    expect(repo.save(run(2)).status).toBe('saved');
    expectInvariants(payload().lifetimeStats);
    expect(repo.health()).toMatchObject({ state: 'ok', incomplete: true }); // acknowledged, still shown
  });

  it('recovery is idempotent: repeated reads, a save, a reload and further saves agree', () => {
    const { s, repo, payload, backups, reopen } = seeded();
    write(s, withLifetime(payload(), { totalCorrect: 700, totalAnswered: 1450 }));
    const first = repo.lifetimeStats().value;
    expect(repo.lifetimeStats().value).toEqual(first);
    expect(backups()).toHaveLength(0); // reads never write
    repo.save(run(251));
    expect(backups()).toHaveLength(1);
    const again = reopen(); // page reload
    expect(again.lifetimeStats()).toMatchObject({
      status: 'ok',
      value: { totalGames: 251, totalCorrect: 804, totalAnswered: 1557 },
    });
    again.save(run(252));
    again.save(run(253));
    expect(backups()).toHaveLength(1); // no new recovery
    expectInvariants(payload().lifetimeStats);
  });

  it('the "may be incomplete" note survives later saves and reloads', () => {
    const { s, repo, payload, reopen } = seeded();
    write(s, withLifetime(payload(), { totalCorrect: 700, totalAnswered: 1450 }));
    repo.save(run(251));
    for (let i = 252; i <= 260; i++) repo.save(run(i));
    const h = reopen().health();
    expect(h).toMatchObject({
      state: 'ok',
      incomplete: true,
      lastRecovery: { issues: expect.arrayContaining(['lifetimeStats']) },
    });
  });

  it('a later recovery keeps (merges) what an earlier recovery found', () => {
    const { s, repo, payload } = seeded();
    write(s, withLifetime(payload(), { totalCorrect: 700, totalAnswered: 1450 }));
    repo.save(run(251));
    write(s, { ...payload(), recentSessionIds: 'x' }); // a second, harmless damage
    repo.save(run(252));
    expect(payload().meta.recovery?.issues).toEqual(
      expect.arrayContaining(['lifetimeStats', 'ledger']),
    );
    expect(repo.health()).toMatchObject({ state: 'ok', incomplete: true });
  });

  it('a repair that lost nothing is reported as repaired, not incomplete', () => {
    const { s, repo, payload } = seeded();
    write(s, { ...payload(), recentSessionIds: 'x' });
    repo.save(run(251));
    expect(repo.health()).toMatchObject({ state: 'ok', incomplete: false });
  });

  it('backup failure while lifting statistics → original value untouched', () => {
    const { s, repo, payload } = seeded();
    const damaged = JSON.stringify(withLifetime(payload(), { totalTimeout: 100 }));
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

  it('an unknown schema version stays protected', () => {
    const { s, repo } = seeded();
    const future = JSON.stringify({ version: 9, lifetimeStats: { totalGames: -1 } });
    s.setItem(STORAGE_KEY, future);
    expect(repo.save(run(251))).toEqual({ status: 'failed', error: 'unknown-version' });
    expect(s.getItem(STORAGE_KEY)).toBe(future);
  });
});

// ───────────────────────────────────────────── P2-03 ─────────────────────────────────────────────

describe('P2-03 — collision-resistant backup keys', () => {
  it('two recoveries in the same millisecond create two different backups', () => {
    let id = 0;
    const { s, repo, payload, backups } = seeded({ now: () => 42, randomId: () => `id${++id}` });
    const first = JSON.stringify({ ...payload(), recentSessionIds: 'a' });
    s.setItem(STORAGE_KEY, first);
    expect(repo.save(run(251)).status).toBe('saved');
    const second = JSON.stringify({ ...payload(), recentSessionIds: 'b' });
    s.setItem(STORAGE_KEY, second);
    expect(repo.save(run(252)).status).toBe('saved');
    const keys = backups();
    expect(keys).toHaveLength(2);
    expect(keys.map((k) => s.getItem(k)).sort()).toEqual([first, second].sort());
    expect(payload().meta.recovery?.backupKey).toBe(keys.find((k) => s.getItem(k) === second));
  });

  it('never overwrites an existing backup even if the generator repeats itself', () => {
    const { s, repo, payload, backups } = seeded({ now: () => 42, randomId: () => 'same' });
    s.setItem(`${CORRUPTED_BACKUP_PREFIX}42:same`, 'older backup');
    s.setItem(STORAGE_KEY, JSON.stringify({ ...payload(), recentSessionIds: 'a' }));
    const outcome = repo.save(run(251));
    expect(s.getItem(`${CORRUPTED_BACKUP_PREFIX}42:same`)).toBe('older backup');
    // with no free key the recovery is refused — the original stays untouched
    expect(outcome).toEqual({ status: 'failed', error: 'backup-failed' });
    expect(backups()).toHaveLength(1);
  });

  it('createBackupKey: unique per call, prefix kept, legacy keys still recognised', () => {
    const taken = new Set<string>();
    let n = 0;
    for (let i = 0; i < 50; i++) {
      const k = createBackupKey(
        CORRUPTED_BACKUP_PREFIX,
        42,
        () => `u${n++}`,
        (x) => taken.has(x),
      );
      expect(k).not.toBeNull();
      expect(taken.has(k!)).toBe(false);
      taken.add(k!);
      expect(isBackupKey(k, CORRUPTED_BACKUP_PREFIX)).toBe(true);
    }
    expect(isBackupKey(`${CORRUPTED_BACKUP_PREFIX}1700000000000`, CORRUPTED_BACKUP_PREFIX)).toBe(
      true,
    );
    expect(isBackupKey(`${QUARANTINE_BACKUP_PREFIX}1`, CORRUPTED_BACKUP_PREFIX)).toBe(false);
    expect(isBackupKey(`${CORRUPTED_BACKUP_PREFIX}x; drop`, CORRUPTED_BACKUP_PREFIX)).toBe(false);
  });

  it('the default generator gives different keys within one millisecond', () => {
    const a = createBackupKey(CORRUPTED_BACKUP_PREFIX, 1, undefined, () => false);
    const b = createBackupKey(CORRUPTED_BACKUP_PREFIX, 1, undefined, () => false);
    expect(a).not.toBe(b);
  });

  it('quarantine overflow backups use the same collision-resistant keys', () => {
    let id = 0;
    const { s, repo, payload } = seeded({ now: () => 42, randomId: () => `q${++id}` });
    const p = payload();
    const junk = Array.from({ length: 60 }, (_, i) => ({ broken: i }));
    write(s, { ...p, records: [...junk, ...p.records] });
    repo.save(run(251));
    const keys = [...s.data.keys()].filter((k) => k.startsWith(QUARANTINE_BACKUP_PREFIX));
    expect(keys).toHaveLength(1);
    expect(isBackupKey(keys[0], QUARANTINE_BACKUP_PREFIX)).toBe(true);
  });
});
