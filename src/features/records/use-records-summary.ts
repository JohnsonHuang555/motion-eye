'use client';
/**
 * Read-only view of local records for pages (home, mode selection). Reads the Phase 2A repository;
 * never writes. Personal best = best of the CURRENT ruleset only (other rulesets are not comparable).
 */
import { useSyncExternalStore } from 'react';
import { APP_VERSION } from '@/config/app';
import { RULESET_VERSION } from '@/features/game/domain/types';
import {
  createLocalStorageRepository,
  STORAGE_KEY,
} from '@/features/game/infrastructure/storage/local-storage-repository';

export interface RecordsSummary {
  /** `null` = no record for the current ruleset yet (0 is a valid best score). */
  readonly best: number | null;
  readonly last: {
    readonly score: number;
    readonly reachedLevel: number;
    readonly completedAt: number;
  } | null;
  readonly totalGames: number;
  readonly readFailed: boolean;
}

export function readRecordsSummary(): RecordsSummary {
  const repo = createLocalStorageRepository({ appVersion: APP_VERSION });
  const best = repo.personalBest(RULESET_VERSION);
  const list = repo.list();
  const life = repo.lifetimeStats();
  const last = list.value.find((r) => r.rulesetVersion === RULESET_VERSION) ?? null;
  return {
    best: best.value?.bestScore ?? null,
    last: last
      ? { score: last.finalScore, reachedLevel: last.reachedLevel, completedAt: last.completedAt }
      : null,
    totalGames: life.value.totalGames,
    readFailed: best.status === 'failed',
  };
}

const subscribe = (onChange: () => void) => {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === STORAGE_KEY) onChange();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
};

let cachedRaw: string | null | undefined;
let cachedSummary: RecordsSummary | null = null;
const getSnapshot = (): RecordsSummary => {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (cachedSummary && raw === cachedRaw) return cachedSummary;
  cachedRaw = raw;
  cachedSummary = readRecordsSummary();
  return cachedSummary;
};

/** `null` during server rendering / before hydration (avoids hydration mismatches). */
export function useRecordsSummary(): RecordsSummary | null {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}
