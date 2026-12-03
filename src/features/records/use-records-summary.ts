'use client';
/**
 * Read-only view of local records for pages (home, mode selection). Reads the Phase 2A repository;
 * never writes. Personal best = best of the CURRENT ruleset only (other rulesets are not comparable).
 */
import { useMemo } from 'react';
import { APP_VERSION } from '@/config/app';
import { useLocalData } from '@/features/data/local-data-store';
import { RULESET_VERSION } from '@/features/game/domain/types';
import { createLocalStorageRepository } from '@/features/game/infrastructure/storage/local-storage-repository';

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

/** From one snapshot of the documents; `null` docs = unreadable (Phase 2D-1 review, ADR-001). */
export function readRecordsSummary(docs: Readonly<Record<string, string>> | null): RecordsSummary {
  const view = docs ? { getItem: (k: string) => docs[k] ?? null, setItem: () => undefined } : null;
  const snap = createLocalStorageRepository({
    getStorage: () => view,
    appVersion: APP_VERSION,
  }).snapshot();
  const best = snap.rulesetBests.find((b) => b.rulesetVersion === RULESET_VERSION) ?? null;
  const last = snap.records.find((r) => r.rulesetVersion === RULESET_VERSION) ?? null;
  return {
    best: best?.bestScore ?? null,
    last: last
      ? { score: last.finalScore, reachedLevel: last.reachedLevel, completedAt: last.completedAt }
      : null,
    totalGames: snap.lifetimeStats.totalGames,
    readFailed: snap.error !== null,
  };
}

/** `null` during server rendering / before hydration / while loading (never "no records"). */
export function useRecordsSummary(): RecordsSummary | null {
  const data = useLocalData();
  return useMemo(
    () =>
      data.status === 'loading'
        ? null
        : readRecordsSummary(data.status === 'ready' ? data.docs : null),
    [data],
  );
}
