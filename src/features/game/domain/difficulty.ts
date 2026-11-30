/**
 * Difficulty & timing — the SINGLE source of truth (GBS v0.1, see docs/GAME_BALANCE.md).
 * All values are initial parameters that have NOT been validated by player testing.
 * UI components, practice mode and help pages must read from here — never re-declare values.
 */
import type { AnswerMode, DifficultySpec, DirectionRule, HeightRule } from './types';

/** Logical play-field size. Displayed size scales uniformly; logic never uses screen pixels. */
export const STAGE_WIDTH = 1000;
export const STAGE_HEIGHT = 600;
/** Vertical safety margin so random heights never clip the target. */
export const STAGE_VERTICAL_MARGIN = 40;

export const CHOICE_ANSWER_MS = 5000;
export const INPUT_ANSWER_MS = 8000;
export const COUNTDOWN_STEPS = 3;
export const COUNTDOWN_STEP_MS = 1000;
export const READY_MIN_MS = 800;
export const READY_MAX_MS = 1500;
export const FEEDBACK_MS = 800;
/** Fixed-length notice shown before the first input-mode question; the answer clock is not running. */
export const MODE_SWITCH_NOTICE_MS = 2500;

export const START_LEVEL = 1;
export const START_LIVES = 3;
export const CORRECT_ANSWERS_PER_LEVEL = 2;
export const MIN_DIGITS = 2;
export const MAX_DIGITS = 8;
export const MIN_BASE_DURATION_MS = 480;
export const INPUT_MODE_FROM_LEVEL = 7;

type Row = readonly [
  level: number,
  digits: number,
  baseDurationMs: number,
  direction: DirectionRule,
  height: HeightRule,
  answer: AnswerMode,
];

/** GBS v0.1 table for Lv.1–14. Lv.15+ is defined by `digitsForLevel`. */
const TABLE: readonly Row[] = [
  [1, 2, 2400, 'ltr', 'center', 'choice'],
  [2, 2, 2060, 'ltr', 'center', 'choice'],
  [3, 2, 1780, 'random', 'center', 'choice'],
  [4, 3, 1530, 'random', 'center', 'choice'],
  [5, 3, 1310, 'random', 'random', 'choice'],
  [6, 3, 1130, 'random', 'random', 'choice'],
  [7, 3, 1130, 'random', 'random', 'input'],
  [8, 4, 970, 'random', 'random', 'input'],
  [9, 4, 840, 'random', 'random', 'input'],
  [10, 4, 720, 'random', 'random', 'input'],
  [11, 5, 720, 'random', 'random', 'input'],
  [12, 5, 620, 'random', 'random', 'input'],
  [13, 5, 530, 'random', 'random', 'input'],
  [14, 6, 530, 'random', 'random', 'input'],
];

/** Lv.15–17 → 6 digits · Lv.18–20 → 7 · Lv.21+ → 8. No maximum level. */
export function digitsForLevel(level: number): number {
  const row = TABLE[level - 1];
  if (row) return row[1];
  if (level <= 17) return 6;
  if (level <= 20) return 7;
  return MAX_DIGITS;
}

const answerTime = (mode: AnswerMode): number =>
  mode === 'choice' ? CHOICE_ANSWER_MS : INPUT_ANSWER_MS;

export function getDifficulty(level: number): DifficultySpec {
  if (!Number.isInteger(level) || level < 1) throw new RangeError(`Invalid level: ${level}`);
  const row = TABLE[level - 1];
  if (row) {
    const [lv, digits, baseDurationMs, direction, height, answerMode] = row;
    return {
      level: lv,
      digits,
      baseDurationMs,
      direction,
      height,
      answerMode,
      answerTimeMs: answerTime(answerMode),
    };
  }
  return {
    level,
    digits: digitsForLevel(level),
    baseDurationMs: MIN_BASE_DURATION_MS,
    direction: 'random',
    height: 'random',
    answerMode: 'input',
    answerTimeMs: INPUT_ANSWER_MS,
  };
}

/** Level reached after `correctCount` correct answers (cumulative, not streak-based). */
export function levelForCorrectCount(startLevel: number, correctCount: number): number {
  return startLevel + Math.floor(correctCount / CORRECT_ANSWERS_PER_LEVEL);
}

/** Rows for documentation/help tables, Lv.1 … `upTo` (the last row stands for "upTo+"). */
export function difficultyTable(upTo = 21): readonly DifficultySpec[] {
  return Array.from({ length: upTo }, (_, i) => getDifficulty(i + 1));
}
