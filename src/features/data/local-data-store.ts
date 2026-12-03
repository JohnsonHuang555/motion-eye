'use client';
/**
 * The app's view of the local game documents (ADR-001): ONE readonly IndexedDB transaction per refresh,
 * shared by Home, Profile, History and Settings.
 *
 *   loading      first read not finished → pages show a loading state, never "no records"
 *   ready        every document from one consistent snapshot
 *   unavailable  the database cannot be opened / read → pages say records cannot be read right now
 *
 * Refreshes after committed changes in this tab or another tab (BroadcastChannel), and on focus /
 * visibility. Each refresh has a generation: an older read finishing late never replaces a newer one.
 */
import { useSyncExternalStore } from 'react';
import type { DbFailure } from '@/features/game/infrastructure/storage/local-db';
import { createGameDataStore } from '@/features/game/infrastructure/storage/local-db-repository';
import { subscribeDataChanged } from './data-events';

export type LocalDataState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly docs: Readonly<Record<string, string>> }
  | { readonly status: 'unavailable'; readonly error: DbFailure };

const LOADING: LocalDataState = { status: 'loading' };
let state: LocalDataState = LOADING;
let generation = 0;
const listeners = new Set<() => void>();
let unsubscribeEvents: (() => void) | null = null;

function emit() {
  for (const l of [...listeners]) l();
}

export function refreshLocalData(): Promise<void> {
  const g = ++generation;
  return createGameDataStore()
    .readDocuments()
    .then((r) => {
      if (g !== generation) return; // a newer refresh was started meanwhile
      state = r.ok
        ? { status: 'ready', docs: Object.fromEntries(r.docs) }
        : { status: 'unavailable', error: r.error };
      emit();
    });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    unsubscribeEvents = subscribeDataChanged(() => void refreshLocalData());
    void refreshLocalData();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      unsubscribeEvents?.();
      unsubscribeEvents = null;
    }
  };
}

const getState = () => state;
const getServerState = () => LOADING;

export function useLocalData(): LocalDataState {
  return useSyncExternalStore(subscribe, getState, getServerState);
}

/** Test helper. */
export function resetLocalDataStoreForTests(): void {
  state = LOADING;
  generation += 1;
  unsubscribeEvents?.();
  unsubscribeEvents = null;
  listeners.clear();
}
