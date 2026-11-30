'use client';
import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import type { GameSessionHandle } from '../hooks/use-game-session';
import type { GameStoreState } from '../stores/game-store';

export const GameContext = createContext<GameSessionHandle | null>(null);

export function useGame(): GameSessionHandle {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('useGame must be used inside <GameContext.Provider>');
  return ctx;
}

export function useGameSnapshot<T>(selector: (s: GameStoreState['snapshot']) => T): T {
  const { store } = useGame();
  return useStore(store, (state) => selector(state.snapshot));
}
