'use client';
import { useEffect } from 'react';
import type { GameStore } from '@/features/game/stores/game-store';
import { useSettings } from '@/features/settings/settings-store';
import { recordQa } from './qa-session';

const viewport = () => `${window.innerWidth}x${window.innerHeight}`;
const stage = () => {
  const r = document.querySelector('[data-testid="stage"]')?.getBoundingClientRect();
  return r ? `${Math.round(r.width)}x${Math.round(r.height)}` : '';
};

/** Records QA rows from snapshot transitions while the tester enabled QA diagnostics (Phase 2D-1). */
export function useQaRecorder(store: GameStore): void {
  const enabled = useSettings().qaDiagnostics;
  useEffect(() => {
    if (!enabled) return;
    let prev = store.getState().snapshot;
    return store.subscribe((state) => {
      const next = state.snapshot;
      if (next === prev) return;
      recordQa(prev, next, { viewport: viewport(), stage: stage() }, performance.now());
      prev = next;
    });
  }, [enabled, store]);
}
