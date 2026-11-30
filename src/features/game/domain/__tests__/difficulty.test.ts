// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  CHOICE_ANSWER_MS,
  INPUT_ANSWER_MS,
  MIN_BASE_DURATION_MS,
  difficultyTable,
  digitsForLevel,
  getDifficulty,
  levelForCorrectCount,
} from '../difficulty';

const EXPECTED: [
  number,
  number,
  number,
  'ltr' | 'random',
  'center' | 'random',
  'choice' | 'input',
][] = [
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
  [15, 6, 480, 'random', 'random', 'input'],
];

describe('difficulty (GBS v0.1)', () => {
  it.each(EXPECTED)('Lv.%i matches the specification', (lv, digits, base, dir, height, mode) => {
    const d = getDifficulty(lv);
    expect(d).toMatchObject({
      level: lv,
      digits,
      baseDurationMs: base,
      direction: dir,
      height,
      answerMode: mode,
    });
    expect(d.answerTimeMs).toBe(mode === 'choice' ? CHOICE_ANSWER_MS : INPUT_ANSWER_MS);
  });

  it('Lv.6 and Lv.7 share speed and length; only the answer mode switches', () => {
    const a = getDifficulty(6);
    const b = getDifficulty(7);
    expect(b.baseDurationMs).toBe(a.baseDurationMs);
    expect(b.digits).toBe(a.digits);
    expect(a.answerMode).toBe('choice');
    expect(b.answerMode).toBe('input');
  });

  it('Lv.15–17 → 6 digits, Lv.18–20 → 7 digits, Lv.21+ → 8 digits', () => {
    for (const lv of [15, 16, 17]) expect(digitsForLevel(lv)).toBe(6);
    for (const lv of [18, 19, 20]) expect(digitsForLevel(lv)).toBe(7);
    for (const lv of [21, 22, 40, 200]) expect(digitsForLevel(lv)).toBe(8);
  });

  it('minimum base duration is 480 ms and there is no level cap', () => {
    for (const lv of [15, 21, 99, 1000])
      expect(getDifficulty(lv).baseDurationMs).toBe(MIN_BASE_DURATION_MS);
    const all = difficultyTable(60).map((d) => d.baseDurationMs);
    expect(Math.min(...all)).toBe(480);
  });

  it('base duration never increases with level', () => {
    const t = difficultyTable(30);
    for (let i = 1; i < t.length; i++)
      expect(t[i]!.baseDurationMs).toBeLessThanOrEqual(t[i - 1]!.baseDurationMs);
  });

  it('levels up every two cumulative correct answers', () => {
    expect([0, 1, 2, 3, 4, 11, 12].map((c) => levelForCorrectCount(1, c))).toEqual([
      1, 1, 2, 2, 3, 6, 7,
    ]);
  });

  it('rejects invalid levels', () => {
    expect(() => getDifficulty(0)).toThrow(RangeError);
    expect(() => getDifficulty(1.5)).toThrow(RangeError);
  });
});
