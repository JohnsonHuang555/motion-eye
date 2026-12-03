/**
 * Repository snapshot (Phase 2D-1): ONE read of the Classic payload gives every derived value.
 *
 * The Phase 2D-1 lock / write-sequence / coordinated-sink tests that lived in this file were removed with
 * those modules (ADR-001). Their guarantees are now tested on the transactional store:
 *   lock serialisation / lost updates       → local-db.test.ts "concurrent tabs", game-data-store.test.ts
 *   lock timeout / failure                  → local-db.test.ts "timeouts and uncertain results"
 *   data epochs, clear vs pending save      → game-data-store.test.ts
 *   write-sequence freshness (mirror lag)   → no longer a failure mode: one store, transactions see the
 *                                             last committed state (no mirror to lag)
 */
import { describe, expect, it, vi } from 'vitest';
import {
  createLocalStorageRepository,
  STORAGE_KEY,
  type RecordSchemaV2,
} from '../storage/local-storage-repository';
import { MemoryStorage } from '../../testing/test-rig';
import { record } from './storage-fixtures';

describe('repository snapshot (one read)', () => {
  it('reads the payload exactly once, never writes, and matches the separate queries', () => {
    const s = new MemoryStorage();
    const repo = createLocalStorageRepository(() => s);
    for (let i = 0; i < 3; i++) repo.save(record(`r${i}`));
    const getItem = vi.spyOn(s, 'getItem');
    const setItem = vi.spyOn(s, 'setItem');
    const snap = repo.snapshot();
    expect(getItem).toHaveBeenCalledTimes(1);
    expect(setItem).not.toHaveBeenCalled();
    expect(snap.records).toEqual(repo.list().value);
    expect(snap.lifetimeStats).toEqual(repo.lifetimeStats().value);
    expect(snap.rulesetBests).toEqual(repo.rulesetBests().value);
    expect(snap.health).toEqual(repo.health());
    expect(snap.error).toBeNull();
  });

  it('keeps unknown-schema protection, recovery notes and read-only recovery evaluation', () => {
    const s = new MemoryStorage();
    const repo = createLocalStorageRepository(() => s);
    repo.save(record('a'));
    const p = JSON.parse(s.getItem(STORAGE_KEY)!) as RecordSchemaV2;
    s.setItem(STORAGE_KEY, JSON.stringify({ ...p, recentSessionIds: 'x' }));
    const before = s.getItem(STORAGE_KEY);
    const snap = repo.snapshot();
    expect(snap.health).toMatchObject({ state: 'partial', issues: ['ledger'] });
    expect(snap.error).toBe('corrupted');
    expect(s.getItem(STORAGE_KEY)).toBe(before); // evaluation never writes
    repo.save(record('b')); // the recovery write
    expect(repo.snapshot().recoveryNote).toMatchObject({ issues: ['ledger'] });
    s.setItem(STORAGE_KEY, JSON.stringify({ version: 7 }));
    expect(repo.snapshot()).toMatchObject({
      health: { state: 'unsupported' },
      error: 'unknown-version',
      records: [],
    });
  });
});
