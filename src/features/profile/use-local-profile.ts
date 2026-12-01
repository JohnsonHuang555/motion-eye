'use client';
/**
 * Read-only snapshot of every local data source the Profile / History pages show. Re-read when
 * Motion Eye's data changes (same tab: data-changed event; other tabs: storage event). Never writes.
 */
import { useSyncExternalStore } from 'react';
import { APP_VERSION } from '@/config/app';
import { subscribeDataChanged } from '@/features/data/local-data';
import type { PracticeSummary } from '@/features/game/domain/practice-summary';
import type {
  GameRecord,
  LifetimeStats,
  RulesetBest,
  StorageErrorKind,
} from '@/features/game/domain/types';
import {
  createLocalStorageRepository,
  STORAGE_KEY,
  type StorageHealth,
} from '@/features/game/infrastructure/storage/local-storage-repository';
import {
  createPracticeRepository,
  PRACTICE_HISTORY_KEY,
} from '@/features/game/infrastructure/storage/practice-repository';

export interface LocalProfile {
  readonly records: readonly GameRecord[];
  readonly lifetime: LifetimeStats;
  readonly bests: readonly RulesetBest[];
  readonly health: StorageHealth;
  readonly classicError: StorageErrorKind | null;
  readonly practice: readonly PracticeSummary[];
  readonly practiceError: StorageErrorKind | null;
}

export function readLocalProfile(): LocalProfile {
  const repo = createLocalStorageRepository({ appVersion: APP_VERSION });
  const list = repo.list();
  const life = repo.lifetimeStats();
  const bests = repo.rulesetBests();
  const practice = createPracticeRepository().list();
  return {
    records: list.value,
    lifetime: life.value,
    bests: bests.value,
    health: repo.health(),
    classicError: list.status === 'failed' ? list.error : null,
    practice: practice.value,
    practiceError: practice.status === 'failed' ? practice.error : null,
  };
}

let cacheKey: string | null = null;
let cache: LocalProfile | null = null;

function rawKey(): string {
  try {
    return `${window.localStorage.getItem(STORAGE_KEY) ?? ''}\u0000${window.localStorage.getItem(PRACTICE_HISTORY_KEY) ?? ''}`;
  } catch {
    return 'unavailable';
  }
}

function getSnapshot(): LocalProfile {
  const key = rawKey();
  if (cache && key === cacheKey) return cache;
  cacheKey = key;
  cache = readLocalProfile();
  return cache;
}

/** `null` on the server and before hydration. */
export function useLocalProfile(): LocalProfile | null {
  return useSyncExternalStore(subscribeDataChanged, getSnapshot, () => null);
}
