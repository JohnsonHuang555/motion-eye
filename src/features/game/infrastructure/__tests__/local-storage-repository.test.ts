import { describe, expect, it } from 'vitest';
import { createLocalStorageRepository, STORAGE_KEY } from '../storage/local-storage-repository';
import { MemoryStorage } from '../../testing/test-rig';
import type { GameRecord } from '../../domain/types';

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
  startedAt: 1,
  completedAt: 60001,
  ...o,
});

describe('LocalStorage record repository', () => {
  it('saves and reads records; best score', () => {
    const s = new MemoryStorage();
    const repo = createLocalStorageRepository(() => s);
    expect(repo.list()).toEqual({ status: 'ok', value: [] });
    expect(repo.save(record())).toEqual({ status: 'saved' });
    expect(repo.save(record({ sessionId: 'b2', finalScore: 3000 }))).toEqual({ status: 'saved' });
    expect(repo.list().value.map((r) => r.sessionId)).toEqual(['b2', 'a1']);
    expect(repo.bestScore()).toEqual({ status: 'ok', value: 3000 });
  });

  it('is idempotent per session id', () => {
    const s = new MemoryStorage();
    const repo = createLocalStorageRepository(() => s);
    repo.save(record());
    expect(repo.save(record({ finalScore: 9999 }))).toEqual({ status: 'duplicate' });
    expect(repo.list().value).toHaveLength(1);
    expect(repo.list().value[0]?.finalScore).toBe(1200);
  });

  it('never stores debug sessions', () => {
    const s = new MemoryStorage();
    const repo = createLocalStorageRepository(() => s);
    expect(repo.save(record({ isDebug: true }))).toEqual({ status: 'skipped-debug' });
    expect(s.data.size).toBe(0);
  });

  it('handles invalid JSON: reports corruption, backs the raw value up, then recovers on save', () => {
    const s = new MemoryStorage();
    s.setItem(STORAGE_KEY, '{oops');
    const repo = createLocalStorageRepository(() => s);
    expect(repo.list()).toEqual({ status: 'failed', error: 'corrupted', value: [] });
    expect(repo.save(record())).toEqual({ status: 'saved' });
    expect([...s.data.keys()].some((k) => k.startsWith(`${STORAGE_KEY}:corrupted:`))).toBe(true);
    expect(repo.list().value).toHaveLength(1);
  });

  it('drops individually invalid entries but keeps valid ones', () => {
    const s = new MemoryStorage();
    s.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        records: [
          record(),
          { sessionId: 'x', finalScore: 'NaN' },
          null,
          record({ sessionId: 'c', accuracy: Number.NaN }),
        ],
      }),
    );
    expect(
      createLocalStorageRepository(() => s)
        .list()
        .value.map((r) => r.sessionId),
    ).toEqual(['a1']);
  });

  it('refuses to overwrite an unknown (newer) schema version', () => {
    const s = new MemoryStorage();
    const raw = JSON.stringify({ version: 99, records: [] });
    s.setItem(STORAGE_KEY, raw);
    const repo = createLocalStorageRepository(() => s);
    expect(repo.list()).toEqual({ status: 'failed', error: 'unknown-version', value: [] });
    expect(repo.save(record())).toEqual({ status: 'failed', error: 'unknown-version' });
    expect(s.getItem(STORAGE_KEY)).toBe(raw);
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

  it('reports quota exceeded', () => {
    const s = new MemoryStorage();
    s.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    expect(createLocalStorageRepository(() => s).save(record())).toEqual({
      status: 'failed',
      error: 'quota-exceeded',
    });
  });

  it('rejects malformed results', () => {
    const s = new MemoryStorage();
    const repo = createLocalStorageRepository(() => s);
    expect(repo.save(record({ accuracy: Number.NaN }))).toEqual({
      status: 'failed',
      error: 'invalid-record',
    });
  });
});
