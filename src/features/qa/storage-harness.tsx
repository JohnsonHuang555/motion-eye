'use client';
/**
 * Test harness for multi-tab storage E2E (Phase 2D-1). Installs `window.__meStorageHarness` with the
 * REAL coordinated sinks / clear / snapshot, plus two deliberately slow read-modify-write variants
 * (with and without the lock) used to show that the race exists and that the lock removes it.
 * Only reachable through /dev/storage-harness in harness builds.
 */
import { useEffect, useState } from 'react';
import { clearLocalDataCoordinated, type DataScope } from '@/features/data/local-data';
import type { GameRecord } from '@/features/game/domain/types';
import { DEFAULT_PRACTICE_CONFIG } from '@/features/game/domain/practice';
import type { PracticeSummary } from '@/features/game/domain/practice-summary';
import {
  coordinatedClassicSink,
  coordinatedPracticeSink,
  type SaveTicket,
} from '@/features/game/infrastructure/storage/coordinated-sinks';
import {
  createLocalStorageRepository,
  STORAGE_KEY,
  type StorageLike,
} from '@/features/game/infrastructure/storage/local-storage-repository';
import { createPracticeRepository } from '@/features/game/infrastructure/storage/practice-repository';
import {
  createStorageLock,
  STORAGE_LOCK_NAME,
} from '@/features/game/infrastructure/storage/storage-lock';
import { createWriteSequence } from '@/features/game/infrastructure/storage/write-sequence';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function harnessRecord(id: string, score = 100): GameRecord {
  const now = Date.now();
  return {
    sessionId: id,
    rulesetVersion: 'gbs-0.1',
    contentType: 'number',
    mode: 'classic',
    seed: 1,
    isDebug: false,
    finalScore: score,
    correctCount: 2,
    wrongCount: 3,
    timeoutCount: 1,
    totalAnswered: 5,
    accuracy: 0.4,
    highestPassedLevel: 1,
    reachedLevel: 2,
    maxCombo: 2,
    fastestSuccessfulBaseDurationMs: 2400,
    actualTravelDurationMs: 2600,
    gameDurationMs: 30_000,
    startedAt: now - 30_000,
    completedAt: now,
  };
}

function harnessSummary(id: string): PracticeSummary {
  const now = Date.now();
  return {
    version: 1,
    id,
    startedAt: now - 60_000,
    completedAt: now,
    config: DEFAULT_PRACTICE_CONFIG,
    rounds: 10,
    correct: 6,
    wrong: 3,
    timeouts: 1,
    accuracy: 0.6,
    maxStreak: 4,
    averageResponseMs: 1200,
    submitted: 9,
    effectiveMs: 55_000,
    pausedMs: 0,
    endedBy: 'limit',
  };
}

/** Same repository save, but with a widened window between the read and the write. */
async function slowSave(id: string, delayMs: number): Promise<string> {
  const raw = localStorage.getItem(STORAGE_KEY);
  await sleep(delayMs);
  const mem = new Map<string, string>(raw === null ? [] : [[STORAGE_KEY, raw]]);
  const shadow: StorageLike = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => void mem.set(k, v),
  };
  const outcome = createLocalStorageRepository({ getStorage: () => shadow }).save(
    harnessRecord(id),
  );
  const next = mem.get(STORAGE_KEY);
  if (next !== undefined) localStorage.setItem(STORAGE_KEY, next);
  return outcome.status;
}

const sequence = createWriteSequence();

function install() {
  const classicRepo = () => createLocalStorageRepository();
  const api = {
    locksSupported: () => typeof navigator !== 'undefined' && Boolean(navigator.locks),
    openTicket: (): SaveTicket => coordinatedClassicSink(classicRepo()).openTicket(),
    saveClassic: async (id: string, ticket?: SaveTicket, score?: number) =>
      (await coordinatedClassicSink(classicRepo()).save(harnessRecord(id, score), ticket)).status,
    saveClassicOutcome: (id: string, ticket?: SaveTicket) =>
      coordinatedClassicSink(classicRepo()).save(harnessRecord(id), ticket),
    saveClassicTimeout: (id: string, timeoutMs: number) =>
      coordinatedClassicSink(classicRepo(), { lock: createStorageLock({ timeoutMs }) }).save(
        harnessRecord(id),
      ),
    saveClassicNoLocks: (id: string) =>
      coordinatedClassicSink(classicRepo(), {
        lock: createStorageLock({ getLocks: () => null }),
      }).save(harnessRecord(id)),
    savePractice: (id: string, ticket?: SaveTicket) =>
      coordinatedPracticeSink(createPracticeRepository()).save(harnessSummary(id), ticket),
    openPracticeTicket: (): SaveTicket =>
      coordinatedPracticeSink(createPracticeRepository()).openTicket(),
    clear: (scopes: DataScope[]) => clearLocalDataCoordinated(scopes),
    snapshot: () => classicRepo().snapshot(),
    practiceCount: () => createPracticeRepository().list().value.length,
    unsafeSlowSave: (id: string, delayMs: number) => slowSave(id, delayMs),
    /** The same slow write under the production protocol: lock + freshness catch-up + sequence. */
    lockedSlowSave: (id: string, delayMs: number) =>
      navigator.locks.request(STORAGE_LOCK_NAME, { mode: 'exclusive' }, async () => {
        const view = await sequence.catchUp(localStorage);
        if (!view.ok) return 'stale';
        const r = await slowSave(id, delayMs);
        sequence.markWritten(localStorage, view.seq + 1);
        await sequence.commit(view.seq + 1);
        return r;
      }),
    /** Lock WITHOUT the freshness step — kept to measure why the lock alone is not enough. */
    lockOnlySlowSave: (id: string, delayMs: number) =>
      navigator.locks.request(STORAGE_LOCK_NAME, { mode: 'exclusive' }, () =>
        slowSave(id, delayMs),
      ),
    holdLock: (ms: number) =>
      navigator.locks.request(STORAGE_LOCK_NAME, { mode: 'exclusive' }, () => sleep(ms)),
  };
  (window as unknown as { __meStorageHarness: typeof api }).__meStorageHarness = api;
}

export function StorageHarness() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    install();
    setReady(true); // eslint-disable-line react-hooks/set-state-in-effect -- harness only
  }, []);
  return (
    <main data-testid="storage-harness" data-ready={ready} className="p-6 font-mono text-sm">
      storage harness {ready ? 'ready' : '…'}
    </main>
  );
}
