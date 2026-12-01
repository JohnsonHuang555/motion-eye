/**
 * Haptic feedback (Phase 2C) — Vibration API where supported; a silent no-op elsewhere.
 * Used only for settled answers / end of run, never during recognition.
 */
export type HapticEvent = 'correct' | 'wrong' | 'gameOver' | 'test';

const PATTERNS: Record<HapticEvent, number | number[]> = {
  correct: 18,
  wrong: [40, 50, 40],
  gameOver: [60, 60, 120],
  test: 30,
};

export function hapticsSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function vibrate(event: HapticEvent): boolean {
  if (!hapticsSupported()) return false;
  try {
    return navigator.vibrate(PATTERNS[event]);
  } catch {
    return false;
  }
}
