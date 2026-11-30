/** Scoring (GBS v0.1). No speed bonus. */

export const COMBO_STEP = 0.05;
export const COMBO_STEPS_MAX = 10;
export const MAX_COMBO_MULTIPLIER = 1 + COMBO_STEP * COMBO_STEPS_MAX; // 1.5

/** comboMultiplier = 1 + min(max(combo, 1) − 1, 10) × 0.05 */
export function comboMultiplier(combo: number): number {
  const steps = Math.min(Math.max(combo, 1) - 1, COMBO_STEPS_MAX);
  // Integer arithmetic avoids float drift such as 1.1500000000000001.
  return (100 + steps * COMBO_STEP * 100) / 100;
}

/** score = round(100 × level × comboMultiplier), using the level of the question being answered. */
export function pointsFor(level: number, combo: number): number {
  return Math.round(100 * level * comboMultiplier(combo));
}

/** Accuracy without NaN: 0 when nothing was answered. */
export function accuracyOf(correct: number, total: number): number {
  return total > 0 ? correct / total : 0;
}
