// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createRandom } from '../random';
import {
  checkChoiceOptions,
  fallbackDistractors,
  generateChoiceOptions,
  generateNumberContent,
  hammingDistance,
  meetsRequired,
} from '../question-generator';

describe('number content', () => {
  it('supports 2–8 digits, ASCII 0–9 only', () => {
    const r = createRandom(5);
    for (let d = 2; d <= 8; d++) {
      for (let k = 0; k < 200; k++)
        expect(generateNumberContent(d, r)).toMatch(new RegExp(`^[0-9]{${d}}$`));
    }
    expect(() => generateNumberContent(1, r)).toThrow(RangeError);
    expect(() => generateNumberContent(9, r)).toThrow(RangeError);
  });
  it('keeps leading zeros (string, never a number)', () => {
    const r = createRandom(3);
    const all = Array.from({ length: 2000 }, () => generateNumberContent(4, r));
    const withZero = all.filter((s) => s.startsWith('0'));
    expect(withZero.length).toBeGreaterThan(0);
    for (const s of withZero) expect(s).toHaveLength(4);
  });
});

describe('choice options', () => {
  it.each(['00', '11', '111', '888', '0000', '00000000', '12', '0281', '99999999'])(
    'repeated / edge content %s satisfies R1–R4',
    (answer) => {
      for (let seed = 0; seed < 300; seed++) {
        const g = generateChoiceOptions(answer, createRandom(seed));
        expect(meetsRequired(g.check), `${answer} seed ${seed}: ${g.options.join(',')}`).toBe(true);
        expect(g.options.filter((o) => o === answer)).toHaveLength(1);
      }
    },
  );

  it('fallback alone always satisfies R1–R5', () => {
    const r = createRandom(11);
    for (let d = 2; d <= 8; d++) {
      for (let k = 0; k < 1000; k++) {
        const answer = generateNumberContent(d, r);
        const c = checkChoiceOptions(answer, [answer, ...fallbackDistractors(answer, r)]);
        expect(c).toEqual({ r1: true, r2: true, r3: true, r4: true, r5: true });
      }
    }
  });

  it('forcing zero sampling attempts uses the fallback (bounded, no loop)', () => {
    const g = generateChoiceOptions('5832', createRandom(1), 0);
    expect(g.fallbackUsed).toBe(true);
    expect(meetsRequired(g.check)).toBe(true);
  });

  it('answer position is shuffled by the seeded RNG', () => {
    const positions = new Set<number>();
    for (let seed = 0; seed < 200; seed++)
      positions.add(generateChoiceOptions('5832', createRandom(seed)).options.indexOf('5832'));
    expect(positions).toEqual(new Set([0, 1, 2, 3]));
  });

  it('same seed reproduces the same options', () => {
    expect(generateChoiceOptions('4711', createRandom(77)).options).toEqual(
      generateChoiceOptions('4711', createRandom(77)).options,
    );
  });

  it('checker detects each rule violation', () => {
    expect(checkChoiceOptions('58', ['58', '58', '12', '34']).r1).toBe(false);
    expect(checkChoiceOptions('58', ['58', '18', '28', '38']).r2).toBe(false); // position 0 unique to the answer
    expect(checkChoiceOptions('583', ['583', '483', '283', '683']).r3).toBe(false); // all change position 0
    expect(checkChoiceOptions('5832', ['5832', '5833', '1111', '5831']).r4).toBe(false);
    expect(hammingDistance('12', '123')).toBe(Number.POSITIVE_INFINITY);
  });
});
