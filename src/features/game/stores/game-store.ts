/**
 * Zustand store — a read-only mirror of the controller snapshot for React.
 * It contains no game rules; the engine stays the single source of truth.
 * Per-frame motion never goes through this store.
 */
import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import { EMPTY_SNAPSHOT } from '../application/game-controller';
import type { GameSnapshot } from '../application/game-controller';

export interface GameStoreState {
  readonly snapshot: GameSnapshot;
  readonly setSnapshot: (snapshot: GameSnapshot) => void;
}

export type GameStore = StoreApi<GameStoreState>;

export function createGameStore(): GameStore {
  return createStore<GameStoreState>()((set) => ({
    snapshot: EMPTY_SNAPSHOT,
    setSnapshot: (snapshot) => set({ snapshot }),
  }));
}
