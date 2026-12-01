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

/**
 * Builds the profile from ONE captured read of each key (Phase 2D-1 snapshot consistency): the classic
 * payload is parsed, validated and recovery-evaluated once, and every statistic comes from that same
 * snapshot. The captured raw strings are also the cache key, so the cached view always matches them.
 */
export function readLocalProfile(
  raw: Readonly<Record<string, string | null>> | null = capture(),
): LocalProfile {
  const frozen = raw === null ? null : frozenStorage(raw);
  const getStorage = () => frozen;
  const snap = createLocalStorageRepository({ getStorage, appVersion: APP_VERSION }).snapshot();
  const practice = createPracticeRepository({ getStorage }).list();
  return {
    records: snap.records,
    lifetime: snap.lifetimeStats,
    bests: snap.rulesetBests,
    health: snap.health,
    classicError: snap.error,
    practice: practice.value,
    practiceError: practice.status === 'failed' ? practice.error : null,
  };
}

const KEYS = [STORAGE_KEY, PRACTICE_HISTORY_KEY] as const;

/** One read of each key; `null` when storage is unavailable. */
function capture(): Record<string, string | null> | null {
  try {
    const out: Record<string, string | null> = {};
    for (const k of KEYS) out[k] = window.localStorage.getItem(k);
    return out;
  } catch {
    return null;
  }
}

/** Read-only view of captured values (writes are impossible by construction). */
function frozenStorage(raw: Readonly<Record<string, string | null>>) {
  return {
    getItem: (k: string) =>
      Object.prototype.hasOwnProperty.call(raw, k) ? (raw[k] ?? null) : null,
    setItem: () => {
      throw new Error('read-only snapshot');
    },
  };
}

let cacheKey: string | null = null;
let cache: LocalProfile | null = null;

function getSnapshot(): LocalProfile {
  const raw = capture();
  const key = raw === null ? 'unavailable' : KEYS.map((k) => raw[k] ?? '').join('\u0000');
  if (cache && key === cacheKey) return cache;
  cacheKey = key;
  cache = readLocalProfile(raw);
  return cache;
}

/** `null` on the server and before hydration. */
export function useLocalProfile(): LocalProfile | null {
  return useSyncExternalStore(subscribeDataChanged, getSnapshot, () => null);
}
