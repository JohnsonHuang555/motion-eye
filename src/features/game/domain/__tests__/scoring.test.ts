// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MAX_COMBO_MULTIPLIER, accuracyOf, comboMultiplier, pointsFor } from '../scoring';

describe('scoring', () => {
  it('first correct answer at Lv.1 scores 100', () => {
    expect(pointsFor(1, 1)).toBe(100);
  });
  it('combo adds 5% per step', () => {
    expect([1, 2, 3, 4, 5, 6].map(comboMultiplier)).toEqual([1, 1.05, 1.1, 1.15, 1.2, 1.25]);
    expect(pointsFor(5, 5)).toBe(600);
  });
  it('multiplier caps at 1.5 (combo ≥ 11)', () => {
    expect(comboMultiplier(11)).toBe(1.5);
    expect(comboMultiplier(500)).toBe(1.5);
    expect(MAX_COMBO_MULTIPLIER).toBe(1.5);
    expect(pointsFor(10, 99)).toBe(1500);
  });
  it('combo 0 counts as the first step', () => {
    expect(comboMultiplier(0)).toBe(1);
  });
  it('accuracy never yields NaN', () => {
    expect(accuracyOf(0, 0)).toBe(0);
    expect(accuracyOf(3, 4)).toBe(0.75);
  });
});
