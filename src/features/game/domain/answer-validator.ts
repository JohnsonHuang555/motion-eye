/**
 * Answer validation shared by every submission path (click, keys 1–4, Enter, confirm button, engine).
 * Values are strings; leading zeros are significant and never converted to numbers.
 */
import type { Question } from './types';

const DIGITS_ONLY = /^[0-9]+$/;
const SINGLE_DIGIT = /^[0-9]$/;

export type ValidationFailure = 'not-digits' | 'wrong-length' | 'not-an-option';

export type Validation =
  { readonly valid: true } | { readonly valid: false; readonly reason: ValidationFailure };

export function validateAnswer(question: Question, value: string): Validation {
  if (question.answerMode === 'choice') {
    return question.options.includes(value)
      ? { valid: true }
      : { valid: false, reason: 'not-an-option' };
  }
  if (!DIGITS_ONLY.test(value)) return { valid: false, reason: 'not-digits' };
  if (value.length !== question.digits) return { valid: false, reason: 'wrong-length' };
  return { valid: true };
}

export const isCorrect = (question: Question, value: string): boolean => value === question.content;

/** Input-buffer editing used by keyboards and the on-screen number pad. */
export type InputKey =
  | { readonly kind: 'digit'; readonly digit: string }
  | { readonly kind: 'backspace' }
  | { readonly kind: 'clear' };

export function applyInputKey(current: string, key: InputKey, maxLength: number): string {
  switch (key.kind) {
    case 'clear':
      return '';
    case 'backspace':
      return current.slice(0, -1);
    case 'digit':
      if (!SINGLE_DIGIT.test(key.digit)) return current; // ignore anything that is not ASCII 0–9
      if (current.length >= maxLength) return current; // never exceed the target length
      return current + key.digit;
  }
}

/** Maps a keyboard `key` to an input action (or null when irrelevant). */
export function inputKeyFromKeyboard(key: string): InputKey | null {
  if (SINGLE_DIGIT.test(key)) return { kind: 'digit', digit: key };
  if (key === 'Backspace') return { kind: 'backspace' };
  if (key === 'Delete') return { kind: 'clear' };
  return null;
}
