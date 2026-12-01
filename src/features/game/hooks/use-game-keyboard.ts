'use client';
import { useEffect } from 'react';
import { inputKeyFromKeyboard } from '../domain/answer-validator';
import type { GameCommands } from './use-game-session';
import type { GameStore } from '../stores/game-store';
import { isInteractiveTarget, mayHandleShortcut } from './keyboard-policy';

/**
 * Desktop shortcuts: 1–4 for options; digits / Backspace / Delete / Enter for typed answers.
 * Follows the keyboard policy in keyboard-policy.ts (native controls keep Enter/Space, no capture in
 * editable fields, IME or modifier combinations, no auto-repeat). `isBlocked()` (the exit dialog is
 * open) disables answering by keyboard — it never pauses time.
 */
export function useGameKeyboard(
  store: GameStore,
  commands: GameCommands,
  isBlocked: () => boolean = () => false,
): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A held Enter on a focused game button would re-activate it on every auto-repeat (typing
      // 55555 on a keypad key, or confirming into the next round). Only the first press counts.
      if (
        e.repeat &&
        e.key === 'Enter' &&
        !e.defaultPrevented &&
        isInteractiveTarget(e.target) &&
        e.target instanceof Element &&
        e.target.closest('[data-testid="game"]')
      ) {
        e.preventDefault();
        return;
      }
      if (isBlocked()) return;
      const s = store.getState().snapshot;
      if (s.phase !== 'ANSWERING' || !s.question) return;
      if (s.question.answerMode === 'choice') {
        const n = Number(e.key);
        const option =
          Number.isInteger(n) && n >= 1 && n <= 4 ? s.question.options?.[n - 1] : undefined;
        if (option !== undefined && mayHandleShortcut(e, 'shortcut')) {
          e.preventDefault();
          commands.submitChoice(option);
        }
        return;
      }
      if (e.key === 'Enter') {
        // Only a complete answer is submitted; otherwise the key is left untouched.
        if (s.canSubmitInput && mayHandleShortcut(e, 'enter')) {
          e.preventDefault();
          commands.submitInput();
        }
        return;
      }
      const key = inputKeyFromKeyboard(e.key);
      if (key && mayHandleShortcut(e, 'shortcut')) {
        e.preventDefault();
        commands.inputKey(key);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store, commands, isBlocked]);
}
