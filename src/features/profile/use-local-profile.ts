'use client';
/**
 * Read-only snapshot of every local data source the Profile / History / Settings pages show, built from
 * ONE database snapshot (`local-data-store.ts`, ADR-001). `null` while loading. Never writes.
 */
import { useMemo } from 'react';
import { APP_VERSION } from '@/config/app';
import { useLocalData } from '@/features/data/local-data-store';
import type { PracticeSummary } from '@/features/game/domain/practice-summary';
import type {
  GameRecord,
  LifetimeStats,
  RulesetBest,
  StorageErrorKind,
} from '@/features/game/domain/types';
import {
  createLocalStorageRepository,
  type StorageHealth,
} from '@/features/game/infrastructure/storage/local-storage-repository';
import { createPracticeRepository } from '@/features/game/infrastructure/storage/practice-repository';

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
 * Builds the profile from ONE snapshot of the documents (Phase 2D-1): the classic payload is parsed,
 * validated and recovery-evaluated once, and every statistic comes from that same snapshot.
 * `null` = the documents could not be read (unavailable — never shown as "no records").
 */
export function readLocalProfile(
  raw: Readonly<Record<string, string | null>> | null,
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

/** `null` on the server, before hydration and while the first snapshot is loading. */
export function useLocalProfile(): LocalProfile | null {
  const data = useLocalData();
  return useMemo(
    () =>
      data.status === 'loading'
        ? null
        : readLocalProfile(data.status === 'ready' ? data.docs : null),
    [data],
  );
}
