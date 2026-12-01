'use client';
import { useEffect } from 'react';
import { inputKeyFromKeyboard } from '../domain/answer-validator';
import type { GameCommands } from './use-game-session';
import type { GameStore } from '../stores/game-store';

/**
 * Desktop shortcuts: 1–4 for options; digits / Backspace / Delete / Enter for typed answers.
 * `isBlocked()` (e.g. the exit dialog is open) disables answering by keyboard — it never pauses time.
 */
export function useGameKeyboard(
  store: GameStore,
  commands: GameCommands,
  isBlocked: () => boolean = () => false,
): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isBlocked()) return;
      const s = store.getState().snapshot;
      if (s.phase !== 'ANSWERING' || !s.question) return;
      if (s.question.answerMode === 'choice') {
        if (e.repeat) return;
        const n = Number(e.key);
        const option =
          Number.isInteger(n) && n >= 1 && n <= 4 ? s.question.options?.[n - 1] : undefined;
        if (option !== undefined) {
          e.preventDefault();
          commands.submitChoice(option);
        }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        commands.submitInput();
        return;
      }
      const key = inputKeyFromKeyboard(e.key);
      if (key) {
        e.preventDefault();
        commands.inputKey(key);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store, commands, isBlocked]);
}
