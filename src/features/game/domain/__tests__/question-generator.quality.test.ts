// @vitest-environment node
/**
 * Bulk quality test (≥ 20,000 generated question sets).
 * Required rules R1–R4 must have ZERO violations; R5 rate and fallback usage are reported.
 */
import { describe, expect, it } from 'vitest';
import { createRandom } from '../random';
import { generateChoiceOptions, generateNumberContent } from '../question-generator';

const PER_LENGTH = 3000; // 7 lengths × 3000 = 21,000 sets

describe('question generator — bulk quality (21,000 sets)', () => {
  it('R1–R4 zero violations; reports R5 rate & fallback usage', () => {
    const rng = createRandom(20261130);
    let total = 0,
      r5 = 0,
      fallbacks = 0,
      worstMs = 0;
    const violations: string[] = [];
    const positionsVaried = new Map<number, Set<number>>();
    for (let digits = 2; digits <= 8; digits++) {
      const seen = new Set<number>();
      for (let k = 0; k < PER_LENGTH; k++) {
        const answer = generateNumberContent(digits, rng);
        const t0 = performance.now();
        const g = generateChoiceOptions(answer, rng);
        worstMs = Math.max(worstMs, performance.now() - t0);
        total++;
        const c = g.check;
        if (!(c.r1 && c.r2 && c.r3 && c.r4))
          violations.push(`${answer}: ${g.options.join(',')} ${JSON.stringify(c)}`);
        if (c.r5) r5++;
        if (g.fallbackUsed) fallbacks++;
        for (const o of g.options)
          for (let i = 0; i < digits; i++) if (o[i] !== answer[i]) seen.add(i);
      }
      positionsVaried.set(digits, seen);
    }
    const report = {
      total,
      r1r4Violations: violations.length,
      r5Rate: +((r5 / total) * 100).toFixed(2),
      fallbacks,
      worstMs: +worstMs.toFixed(2),
    };
    console.info('[quality-report]', JSON.stringify(report));
    expect(total).toBeGreaterThanOrEqual(20_000);
    expect(violations.slice(0, 5)).toEqual([]);
    for (const [digits, seen] of positionsVaried)
      expect(seen.size, `every position varies for ${digits} digits`).toBe(digits);
    expect(r5 / total).toBeGreaterThan(0.95);
  });
});
