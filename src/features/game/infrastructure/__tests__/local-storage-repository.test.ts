import { describe, expect, it } from 'vitest';
import {
  CORRUPTED_BACKUP_PREFIX,
  createLocalStorageRepository,
  MAX_LEDGER_IDS,
  MAX_QUARANTINE,
  MAX_RECORDS,
  QUARANTINE_BACKUP_PREFIX,
  type RecordSchemaV2,
  STORAGE_KEY,
} from '../storage/local-storage-repository';
import { MemoryStorage } from '../../testing/test-rig';
import type { GameRecord } from '../../domain/types';
import { RULESET_VERSION } from '../../domain/types';

const record = (o: Partial<GameRecord> = {}): GameRecord => ({
  sessionId: 'a1',
  rulesetVersion: 'gbs-0.1',
  contentType: 'number',
  mode: 'classic',
  seed: 1,
  isDebug: false,
  finalScore: 1200,
  correctCount: 8,
  wrongCount: 3,
  timeoutCount: 1,
  totalAnswered: 11,
  accuracy: 8 / 11,
  highestPassedLevel: 4,
  reachedLevel: 5,
  maxCombo: 5,
  fastestSuccessfulBaseDurationMs: 1530,
  actualTravelDurationMs: 1790,
  gameDurationMs: 60000,
  startedAt: 1000,
  completedAt: 61000,
  ...o,
});

/** A small, valid run with a distinct id/score/time. */
const run = (i: number, o: Partial<GameRecord> = {}) =>
  record({
    sessionId: `s${i}`,
    finalScore: 100 + i,
    correctCount: 2,
    wrongCount: 3,
    timeoutCount: 0,
    totalAnswered: 5,
    accuracy: 0.4,
    highestPassedLevel: 1,
    reachedLevel: 2,
    maxCombo: 1,
    fastestSuccessfulBaseDurationMs: 2000,
    gameDurationMs: 1000,
    startedAt: 1000 + i * 10_000,
    completedAt: 2000 + i * 10_000,
    ...o,
  });

const setup = () => {
  const s = new MemoryStorage();
  let t = 1_000_000;
  const repo = createLocalStorageRepository({
    getStorage: () => s,
    appVersion: '9.9.9',
    now: () => t++,
  });
  const payload = () => JSON.parse(s.getItem(STORAGE_KEY) ?? 'null') as RecordSchemaV2;
  return { s, repo, payload };
};

const v1 = (records: unknown[]) => JSON.stringify({ version: 1, records });

describe('LocalStorage repository — basics', () => {
  it('saves records into a single V2 payload with app, schema and ruleset versions', () => {
    const { repo, payload } = setup();
    expect(repo.list()).toEqual({ status: 'ok', value: [] });
    expect(repo.lifetimeStats().value.totalGames).toBe(0);
    expect(repo.save(record())).toEqual({ status: 'saved' });
    expect(repo.save(record({ sessionId: 'b2', finalScore: 3000 }))).toEqual({ status: 'saved' });
    expect(repo.list().value.map((r) => r.sessionId)).toEqual(['b2', 'a1']);
    const p = payload();
    expect(p.version).toBe(2);
    expect(p.meta.appVersion).toBe('9.9.9');
    expect(p.records[0]?.rulesetVersion).toBe('gbs-0.1');
    expect(p.lifetimeStats.totalGames).toBe(2);
  });

  it('never stores debug sessions and they never touch statistics', () => {
    const { s, repo } = setup();
    expect(repo.save(record({ isDebug: true }))).toEqual({ status: 'skipped-debug' });
    expect(s.data.size).toBe(0);
    repo.save(run(1));
    expect(repo.save(record({ sessionId: 'dbg', isDebug: true, finalScore: 999_999 }))).toEqual({
      status: 'skipped-debug',
    });
    expect(repo.lifetimeStats().value).toMatchObject({ totalGames: 1, bestScore: 101 });
    expect(repo.personalBest(RULESET_VERSION).value?.bestScore).toBe(101);
  });
});

describe('P1-01 lifetime statistics survive pruning', () => {
  it('keeps best score / level / combo after the best record is pruned (201+ records)', () => {
    const { repo } = setup();
    expect(
      repo.save(
        run(0, {
          finalScore: 50_000,
          correctCount: 30,
          wrongCount: 3,
          totalAnswered: 33,
          accuracy: 30 / 33,
          maxCombo: 25,
          highestPassedLevel: 15,
          reachedLevel: 16,
          fastestSuccessfulBaseDurationMs: 600,
        }),
      ),
    ).toEqual({ status: 'saved' });
    for (let i = 1; i <= MAX_RECORDS + 5; i++) expect(repo.save(run(i)).status).toBe('saved');

    const list = repo.list().value;
    expect(list).toHaveLength(MAX_RECORDS);
    expect(list.some((r) => r.sessionId === 's0')).toBe(false); // the best run was pruned …
    const life = repo.lifetimeStats().value;
    expect(life.bestScore).toBe(50_000); // … but the career best did not drop
    expect(life.maxCombo).toBe(25);
    expect(life.highestPassedLevel).toBe(15);
    expect(life.fastestSuccessfulBaseDurationMs).toBe(600);
    expect(life.totalGames).toBe(MAX_RECORDS + 6); // not capped at 200
    expect(life.totalCorrect).toBe(30 + (MAX_RECORDS + 5) * 2);
    expect(life.totalWrong).toBe(3 + (MAX_RECORDS + 5) * 3);
    expect(life.totalAnswered).toBe(life.totalCorrect + life.totalWrong);
    expect(life.totalPlaytimeMs).toBe(1000 * (MAX_RECORDS + 6));
    expect(repo.personalBest(RULESET_VERSION).value).toMatchObject({
      bestScore: 50_000,
      bestScoreSessionId: 's0',
      games: MAX_RECORDS + 6,
    });
  });

  it('accumulates totals including time-outs', () => {
    const { repo } = setup();
    repo.save(record());
    repo.save(record({ sessionId: 'b', timeoutCount: 3 }));
    expect(repo.lifetimeStats().value).toMatchObject({
      totalGames: 2,
      totalCorrect: 16,
      totalWrong: 6,
      totalTimeout: 4,
      totalAnswered: 22,
      totalPlaytimeMs: 120_000,
    });
  });

  it('counts a session once (duplicate save)', () => {
    const { repo } = setup();
    repo.save(record());
    expect(repo.save(record({ finalScore: 9999 }))).toEqual({ status: 'duplicate' });
    expect(repo.list().value).toHaveLength(1);
    expect(repo.lifetimeStats().value).toMatchObject({ totalGames: 1, bestScore: 1200 });
  });

  it('detects a duplicate of a session already pruned from the recent list (ledger window)', () => {
    const { repo } = setup();
    repo.save(run(0));
    for (let i = 1; i <= MAX_RECORDS + 10; i++) repo.save(run(i));
    expect(repo.list().value.some((r) => r.sessionId === 's0')).toBe(false);
    expect(repo.save(run(0))).toEqual({ status: 'duplicate' });
    expect(repo.lifetimeStats().value.totalGames).toBe(MAX_RECORDS + 11);
  });

  it('documents the bounded idempotency window: ids older than the ledger are accepted again', () => {
    const { repo, payload } = setup();
    for (let i = 0; i <= MAX_LEDGER_IDS; i++) repo.save(run(i));
    expect(payload().recentSessionIds).toHaveLength(MAX_LEDGER_IDS);
    expect(payload().recentSessionIds.includes('s0')).toBe(false);
    expect(repo.save(run(0)).status).toBe('saved'); // outside the 1000-run window
    expect(repo.save(run(1)).status).toBe('saved');
    expect(repo.save(run(MAX_LEDGER_IDS))).toEqual({ status: 'duplicate' });
  });
});

describe('P1-02 ruleset compatibility', () => {
  it('reads older/other ruleset records, keeps them when saving new ones, and separates bests', () => {
    const { s, repo } = setup();
    repo.save(record({ sessionId: 'old', rulesetVersion: 'gbs-0.0', finalScore: 90_000 }));
    expect(repo.save(record({ sessionId: 'new', finalScore: 500 }))).toEqual({ status: 'saved' });
    // simulate a future ruleset (a newer app wrote it) — still structurally valid, so it is kept
    repo.save(record({ sessionId: 'future', rulesetVersion: 'gbs-1.0', finalScore: 7 }));
    const reopened = createLocalStorageRepository(() => s);
    expect(reopened.list().value.map((r) => r.sessionId)).toEqual(['future', 'new', 'old']);
    expect(reopened.personalBest('gbs-0.1').value?.bestScore).toBe(500);
    expect(reopened.personalBest('gbs-0.0').value?.bestScore).toBe(90_000);
    expect(reopened.personalBest('gbs-1.0').value?.bestScore).toBe(7);
    expect(reopened.rulesetBests().value).toHaveLength(3);
    expect(reopened.lifetimeStats().value).toMatchObject({ totalGames: 3, bestScore: 90_000 });
  });

  it('returns an empty state for the current ruleset instead of another ruleset’s best', () => {
    const { repo } = setup();
    repo.save(record({ sessionId: 'old', rulesetVersion: 'gbs-0.0', finalScore: 90_000 }));
    expect(repo.personalBest(RULESET_VERSION)).toEqual({ status: 'ok', value: null });
    expect(repo.lifetimeStats().value.totalGames).toBe(1); // career count is not reset by rulesets
  });

  it('quarantines (does not delete) records with an unreadable ruleset id', () => {
    const { s, repo, payload } = setup();
    s.setItem(
      STORAGE_KEY,
      v1([record(), record({ sessionId: 'x', rulesetVersion: 'GBS 0.1 !!' })]),
    );
    expect(repo.list().value.map((r) => r.sessionId)).toEqual(['a1']);
    repo.save(record({ sessionId: 'n' }));
    expect(payload().quarantine).toHaveLength(1);
    expect((payload().quarantine[0]?.value as GameRecord).sessionId).toBe('x');
  });

  it('never overwrites an unsupported (newer) schema version', () => {
    const { s, repo } = setup();
    const raw = JSON.stringify({ version: 3, anything: true });
    s.setItem(STORAGE_KEY, raw);
    expect(repo.list()).toEqual({ status: 'failed', error: 'unknown-version', value: [] });
    expect(repo.personalBest(RULESET_VERSION)).toEqual({
      status: 'failed',
      error: 'unknown-version',
      value: null,
    });
    expect(repo.save(record())).toEqual({ status: 'failed', error: 'unknown-version' });
    expect(s.getItem(STORAGE_KEY)).toBe(raw);
  });
});

describe('V1 → V2 migration', () => {
  const v1Records = [
    record({ sessionId: 'c', finalScore: 300, completedAt: 90_000, startedAt: 30_000 }),
    record({ sessionId: 'b', finalScore: 5000, maxCombo: 7, highestPassedLevel: 5 }),
    record({ sessionId: 'b', finalScore: 5000, maxCombo: 7, highestPassedLevel: 5 }), // duplicate id
    { sessionId: 'broken', finalScore: 'NaN' },
  ];

  it('keeps every valid record, seeds statistics from them, quarantines invalid ones', () => {
    const { s, repo, payload } = setup();
    s.setItem(STORAGE_KEY, v1(v1Records));
    expect(repo.list()).toEqual({ status: 'ok', value: [v1Records[0], v1Records[1]] });
    expect(repo.lifetimeStats().value).toMatchObject({
      totalGames: 2,
      bestScore: 5000,
      maxCombo: 7,
      highestPassedLevel: 5,
    });
    // reading does not write; the V1 value stays as-is until a successful save
    expect(JSON.parse(s.getItem(STORAGE_KEY) ?? '{}').version).toBe(1);
    expect(repo.save(record({ sessionId: 'd', finalScore: 100 }))).toEqual({ status: 'saved' });
    const p = payload();
    expect(p.version).toBe(2);
    expect(p.meta.migratedFrom).toBe(1);
    expect(p.records.map((r) => r.sessionId)).toEqual(['d', 'c', 'b']);
    expect(p.lifetimeStats.totalGames).toBe(3);
    expect(p.quarantine).toHaveLength(1);
  });

  it('is idempotent: repeated reads/migrations never double-count', () => {
    const { s, repo } = setup();
    s.setItem(STORAGE_KEY, v1(v1Records));
    for (let i = 0; i < 3; i++) expect(repo.lifetimeStats().value.totalGames).toBe(2);
    repo.save(record({ sessionId: 'd' }));
    for (let i = 0; i < 3; i++)
      expect(createLocalStorageRepository(() => s).lifetimeStats().value.totalGames).toBe(3);
    // re-saving a migrated session is a duplicate
    expect(repo.save(v1Records[1] as GameRecord)).toEqual({ status: 'duplicate' });
  });

  it('leaves the V1 data untouched when the migrating write fails', () => {
    const { s, repo } = setup();
    const raw = v1(v1Records);
    s.setItem(STORAGE_KEY, raw);
    s.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    expect(repo.save(record({ sessionId: 'd' }))).toEqual({
      status: 'failed',
      error: 'quota-exceeded',
    });
    expect(s.getItem(STORAGE_KEY)).toBe(raw);
    expect(repo.list().value).toHaveLength(2);
  });

  it('only counts V1 records that still exist (pruned history cannot be recovered)', () => {
    const { s, repo } = setup();
    s.setItem(STORAGE_KEY, v1([]));
    expect(repo.lifetimeStats().value).toMatchObject({ totalGames: 0, bestScore: 0 });
  });
});

describe('P2-03 validation and corruption protection', () => {
  it.each<[string, Partial<GameRecord>]>([
    ['negative score', { finalScore: -1 }],
    ['fractional score', { finalScore: 1.5 }],
    ['negative correct', { correctCount: -1 }],
    ['NaN accuracy', { accuracy: Number.NaN }],
    ['accuracy > 1', { accuracy: 1.2 }],
    ['level 0', { reachedLevel: 0 }],
    ['negative duration', { gameDurationMs: -5 }],
    ['zero base duration', { fastestSuccessfulBaseDurationMs: 0 }],
    ['negative travel', { actualTravelDurationMs: -1 }],
    ['infinite timestamp', { startedAt: Number.POSITIVE_INFINITY }],
    ['totals do not add up', { totalAnswered: 12 }],
    ['timeouts > wrong', { timeoutCount: 4 }],
    ['combo > correct', { maxCombo: 9 }],
    ['passed > reached', { highestPassedLevel: 6 }],
    ['completed before started', { completedAt: 0 }],
    ['inconsistent accuracy', { accuracy: 0.5 }],
    ['debug flag', { isDebug: 'no' as unknown as boolean }],
  ])('rejects invalid records: %s', (_, o) => {
    const { s, repo } = setup();
    expect(repo.save(record(o))).toEqual({ status: 'failed', error: 'invalid-record' });
    expect(s.data.size).toBe(0);
  });

  it('accepts a valid zero-answer run (accuracy 0, no fastest time)', () => {
    const { repo } = setup();
    expect(
      repo.save(
        record({
          finalScore: 0,
          correctCount: 0,
          wrongCount: 0,
          timeoutCount: 0,
          totalAnswered: 0,
          accuracy: 0,
          maxCombo: 0,
          highestPassedLevel: 0,
          reachedLevel: 1,
          fastestSuccessfulBaseDurationMs: null,
          actualTravelDurationMs: null,
        }),
      ),
    ).toEqual({ status: 'saved' });
  });

  it('invalid JSON: verified backup first, then rebuild', () => {
    const { s, repo } = setup();
    s.setItem(STORAGE_KEY, '{oops');
    expect(repo.list()).toEqual({ status: 'failed', error: 'corrupted', value: [] });
    expect(repo.save(record())).toEqual({ status: 'saved' });
    const backups = [...s.data.keys()].filter((k) => k.startsWith(CORRUPTED_BACKUP_PREFIX));
    expect(backups).toHaveLength(1);
    expect(s.getItem(backups[0] ?? '')).toBe('{oops');
    expect(repo.list()).toEqual({ status: 'ok', value: [record()] });
  });

  it('does not overwrite corrupted data when the backup fails', () => {
    const { s, repo } = setup();
    s.setItem(STORAGE_KEY, '{oops');
    const original = s.setItem.bind(s);
    s.setItem = (k, v) => {
      if (k.startsWith(CORRUPTED_BACKUP_PREFIX))
        throw new DOMException('full', 'QuotaExceededError');
      original(k, v);
    };
    expect(repo.save(record())).toEqual({ status: 'failed', error: 'backup-failed' });
    expect(s.getItem(STORAGE_KEY)).toBe('{oops');
  });

  it('treats inconsistent V2 statistics as corruption and salvages valid records after backup', () => {
    const { s, repo, payload } = setup();
    repo.save(record({ finalScore: 4000 }));
    const p = payload();
    s.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...p, lifetimeStats: { ...p.lifetimeStats, bestScore: 10 } }),
    );
    expect(repo.lifetimeStats().status).toBe('failed');
    expect(repo.list().value.map((r) => r.sessionId)).toEqual(['a1']); // salvaged view
    expect(repo.save(record({ sessionId: 'z' })).status).toBe('saved');
    expect([...s.data.keys()].some((k) => k.startsWith(CORRUPTED_BACKUP_PREFIX))).toBe(true);
    expect(repo.lifetimeStats().value).toMatchObject({ totalGames: 2, bestScore: 4000 });
  });

  it('rejects inconsistent lifetime statistics (timeouts > wrong)', () => {
    const { s, repo, payload } = setup();
    repo.save(record());
    const p = payload();
    s.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...p, lifetimeStats: { ...p.lifetimeStats, totalTimeout: 99 } }),
    );
    expect(repo.lifetimeStats()).toMatchObject({ status: 'failed', error: 'corrupted' });
  });

  it('moves invalid entries of a V2 payload to quarantine instead of deleting them', () => {
    const { s, repo, payload } = setup();
    repo.save(record());
    const p = payload();
    s.setItem(STORAGE_KEY, JSON.stringify({ ...p, records: [...p.records, { sessionId: 'bad' }] }));
    expect(repo.list()).toEqual({ status: 'ok', value: [record()] });
    repo.save(record({ sessionId: 'n' }));
    expect(payload().quarantine.map((q) => (q.value as { sessionId: string }).sessionId)).toEqual([
      'bad',
    ]);
  });

  it('backs quarantine overflow up before trimming it', () => {
    const { s, repo, payload } = setup();
    repo.save(record());
    const p = payload();
    const quarantine = Array.from({ length: MAX_QUARANTINE + 3 }, (_, i) => ({
      reason: 'x',
      at: i,
      value: i,
    }));
    s.setItem(STORAGE_KEY, JSON.stringify({ ...p, quarantine }));
    expect(repo.save(record({ sessionId: 'n' })).status).toBe('saved');
    expect(payload().quarantine).toHaveLength(MAX_QUARANTINE);
    const backup = [...s.data.keys()].find((k) => k.startsWith(QUARANTINE_BACKUP_PREFIX));
    expect(JSON.parse(s.getItem(backup ?? '') ?? '[]')).toHaveLength(3);
  });

  it('handles unavailable storage and thrown exceptions', () => {
    expect(createLocalStorageRepository(() => null).save(record())).toEqual({
      status: 'failed',
      error: 'unavailable',
    });
    const throwing = createLocalStorageRepository(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(throwing.list().status).toBe('failed');
    expect(throwing.save(record()).status).toBe('failed');
    const getThrows = createLocalStorageRepository(() => ({
      getItem: () => {
        throw new Error('x');
      },
      setItem: () => undefined,
    }));
    expect(getThrows.list()).toEqual({ status: 'failed', error: 'unavailable', value: [] });
  });

  it('reports quota exceeded and keeps the previous payload', () => {
    const { s, repo } = setup();
    repo.save(record());
    const before = s.getItem(STORAGE_KEY);
    s.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    expect(repo.save(record({ sessionId: 'q' }))).toEqual({
      status: 'failed',
      error: 'quota-exceeded',
    });
    expect(s.getItem(STORAGE_KEY)).toBe(before);
    expect(repo.lifetimeStats().value.totalGames).toBe(1);
  });
});

describe('Technical debt TD-02: ruleset ids that are Object.prototype member names', () => {
  it.each(['constructor', 'tostring', 'valueof', 'hasownproperty', 'isprototypeof'])(
    'ruleset "%s" has no best before it is saved, and is stored like any other',
    (id) => {
      const { repo } = setup();
      expect(repo.personalBest(id)).toEqual({ status: 'ok', value: null });
      expect(repo.save(record({ rulesetVersion: id, finalScore: 321 }))).toEqual({
        status: 'saved',
      });
      expect(repo.personalBest(id).value).toMatchObject({
        rulesetVersion: id,
        bestScore: 321,
        games: 1,
      });
      expect(repo.lifetimeStats().value.totalGames).toBe(1);
    },
  );

  it('"constructor" really is a valid ruleset id for the pattern (so it can occur)', () => {
    const { repo } = setup();
    repo.save(record({ sessionId: 'x1', rulesetVersion: 'constructor', finalScore: 5 }));
    repo.save(record({ sessionId: 'x2', rulesetVersion: 'constructor', finalScore: 9 }));
    expect(repo.personalBest('constructor').value).toMatchObject({ games: 2, bestScore: 9 });
    expect(repo.rulesetBests().value).toHaveLength(1);
  });

  it('a "__proto__" key inside stored rulesetBests is treated as corruption, never as a prototype', () => {
    const { s, repo, payload } = setup();
    repo.save(record());
    const raw = JSON.stringify(payload()).replace(
      '"rulesetBests":{',
      '"rulesetBests":{"__proto__":{"polluted":true},',
    );
    s.setItem(STORAGE_KEY, raw);
    expect(repo.lifetimeStats().status).toBe('failed');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(repo.personalBest('polluted').value).toBeNull();
  });
});
