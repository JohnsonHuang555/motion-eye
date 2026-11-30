// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createRandom, shuffle } from '../random';

describe('RandomSource (Mulberry32)', () => {
  it('produces a fixed, known sequence for seed 1 (regression guard)', () => {
    const r = createRandom(1);
    const seq = Array.from({ length: 5 }, () => r.next());
    // Reference values of Mulberry32(1) — changing them changes every recorded seed.
    expect(seq.map((v) => v.toFixed(10))).toEqual([
      '0.6270739406',
      '0.0027357212',
      '0.5274470400',
      '0.9810509675',
      '0.9683778982',
    ]);
  });
  it('same seed → same sequence; different seed → different sequence', () => {
    const a = createRandom(42),
      b = createRandom(42),
      c = createRandom(43);
    const sa = Array.from({ length: 50 }, () => a.next());
    expect(Array.from({ length: 50 }, () => b.next())).toEqual(sa);
    expect(Array.from({ length: 50 }, () => c.next())).not.toEqual(sa);
  });
  it('values are in [0,1) and int() respects bounds', () => {
    const r = createRandom(7);
    for (let i = 0; i < 10_000; i++) {
      const v = r.next();
      expect(v >= 0 && v < 1).toBe(true);
      const n = r.int(2, 5);
      expect(n >= 2 && n <= 5 && Number.isInteger(n)).toBe(true);
    }
  });
  it('rejects invalid ranges and empty picks', () => {
    const r = createRandom(1);
    expect(() => r.int(3, 2)).toThrow(RangeError);
    expect(() => r.pick([])).toThrow(RangeError);
    expect(() => createRandom(Number.NaN)).toThrow(RangeError);
  });
  it('shuffle is a permutation and deterministic', () => {
    const items = [1, 2, 3, 4, 5, 6];
    const s1 = shuffle(items, createRandom(9));
    expect([...s1].sort()).toEqual(items);
    expect(shuffle(items, createRandom(9))).toEqual(s1);
  });
});
