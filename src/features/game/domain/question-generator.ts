/**
 * Question generation (number content).
 *
 * Content: ASCII digits 0–9, repeats and leading zeros allowed, 2–8 digits, always a string.
 *
 * Multiple-choice quality rules (GBS v0.1):
 *   R1  four options, same length, all unique, the answer exactly once            (required)
 *   R2  for every position, the answer's character also appears in ≥1 distractor   (required)
 *   R3  distractor changes cover ≥ 2 distinct positions                            (required)
 *   R4  each distractor's Hamming distance to the answer is in [1, min(3, digits)] (required)
 *   R5  per-position majority vote does not reconstruct the answer                 (quality, best effort)
 *
 * Every loop is bounded. When sampling fails, a deterministic fallback that satisfies R1–R5 is used.
 */
import { MAX_DIGITS, MIN_DIGITS } from './difficulty';
import { shuffle } from './random';
import type { ChoiceOptions, RandomSource } from './types';

export const SIMILAR_GLYPHS: Readonly<Record<string, readonly string[]>> = {
  '0': ['8', '6', '9'],
  '1': ['7', '4'],
  '2': ['7', '5'],
  '3': ['8', '5'],
  '4': ['9', '1'],
  '5': ['6', '3'],
  '6': ['9', '5', '8'],
  '7': ['1', '2'],
  '8': ['0', '3', '6'],
  '9': ['6', '0', '4'],
};

export const DIGITS = '0123456789';
export const MAX_SELECTION_ATTEMPTS = 160;
const RANDOM_REPLACEMENTS_PER_POSITION = 2;
const MULTI_REPLACEMENT_SAMPLES = 16;

export function generateNumberContent(digits: number, random: RandomSource): string {
  if (!Number.isInteger(digits) || digits < MIN_DIGITS || digits > MAX_DIGITS)
    throw new RangeError(`digits must be ${MIN_DIGITS}–${MAX_DIGITS}`);
  let out = '';
  for (let i = 0; i < digits; i++) out += DIGITS[random.int(0, 9)];
  return out;
}

export function hammingDistance(a: string, b: string): number {
  if (a.length !== b.length) return Number.POSITIVE_INFINITY;
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d;
}

const setAt = (s: string, i: number, c: string): string => s.slice(0, i) + c + s.slice(i + 1);
const swap = (s: string, i: number, j: number): string => {
  const a = s.split('');
  const x = a[i];
  const y = a[j];
  if (x === undefined || y === undefined) return s;
  a[i] = y;
  a[j] = x;
  return a.join('');
};
const otherDigit = (c: string, random: RandomSource): string => {
  const pool = DIGITS.replace(c, '');
  return pool[random.int(0, pool.length - 1)] ?? '0';
};
const similarOrNext = (c: string, k = 0): string => {
  const sim = SIMILAR_GLYPHS[c];
  if (sim && sim.length > 0) return sim[k % sim.length] ?? sim[0] ?? '0';
  return String((Number(c) + 1 + k) % 10);
};

export interface OptionCheck {
  readonly r1: boolean;
  readonly r2: boolean;
  readonly r3: boolean;
  readonly r4: boolean;
  readonly r5: boolean;
}

export function checkChoiceOptions(answer: string, options: readonly string[]): OptionCheck {
  const n = answer.length;
  const distractors = options.filter((o) => o !== answer);
  const r1 =
    options.length === 4 &&
    new Set(options).size === 4 &&
    options.filter((o) => o === answer).length === 1 &&
    options.every((o) => o.length === n && /^[0-9]+$/.test(o));

  let r2 = true;
  let r5 = false;
  for (let i = 0; i < n; i++) {
    const ch = answer[i];
    if (!distractors.some((d) => d[i] === ch)) r2 = false;
    const freq = new Map<string, number>();
    for (const o of options) freq.set(o[i] ?? '', (freq.get(o[i] ?? '') ?? 0) + 1);
    const max = Math.max(...freq.values());
    const leaders = [...freq.values()].filter((v) => v === max).length;
    const answerIsStrictPlurality = (freq.get(ch ?? '') ?? 0) === max && leaders === 1;
    if (!answerIsStrictPlurality) r5 = true;
  }

  const changed = new Set<number>();
  for (const d of distractors) for (let i = 0; i < n; i++) if (d[i] !== answer[i]) changed.add(i);
  const r3 = changed.size >= Math.min(2, n);

  const maxH = Math.min(3, n);
  const r4 =
    distractors.length === 3 &&
    distractors.every((d) => {
      const h = hammingDistance(answer, d);
      return h >= 1 && h <= maxH;
    });
  return { r1, r2, r3, r4, r5 };
}

export const meetsRequired = (c: OptionCheck): boolean => c.r1 && c.r2 && c.r3 && c.r4;

/** Bounded candidate set built from the five strategies. */
export function distractorCandidates(answer: string, random: RandomSource): string[] {
  const n = answer.length;
  const out = new Set<string>();
  // adjacent swap
  for (let i = 0; i < n - 1; i++) if (answer[i] !== answer[i + 1]) out.add(swap(answer, i, i + 1));
  // order adjustment: swap two apart
  for (let i = 0; i < n - 2; i++) if (answer[i] !== answer[i + 2]) out.add(swap(answer, i, i + 2));
  for (let i = 0; i < n; i++) {
    const c = answer[i] ?? '0';
    // similar-glyph replacement
    for (const s of SIMILAR_GLYPHS[c] ?? []) out.add(setAt(answer, i, s));
    // single random replacement
    for (let k = 0; k < RANDOM_REPLACEMENTS_PER_POSITION; k++)
      out.add(setAt(answer, i, otherDigit(c, random)));
  }
  // multiple replacement (two positions)
  for (let k = 0; k < MULTI_REPLACEMENT_SAMPLES && n >= 2; k++) {
    const i = random.int(0, n - 1);
    let j = random.int(0, n - 2);
    if (j >= i) j += 1;
    out.add(
      setAt(
        setAt(answer, i, otherDigit(answer[i] ?? '0', random)),
        j,
        similarOrNext(answer[j] ?? '0', k),
      ),
    );
  }
  const maxH = Math.min(3, n);
  return [...out].filter(
    (d) =>
      d !== answer &&
      d.length === n &&
      hammingDistance(answer, d) <= maxH &&
      hammingDistance(answer, d) >= 1,
  );
}

/**
 * Deterministic fallback — a 2×2 "square" on positions i ≠ j:
 *   d1 = answer with i→x,  d2 = answer with j→y,  d3 = answer with i→x and j→y.
 * R1: x ≠ answer[i], y ≠ answer[j] ⇒ all distinct. R2: every position keeps answer's char in some distractor.
 * R3: positions {i, j}. R4: distances 1, 1, 2 (≤ min(3, n) since n ≥ 2). R5: position i is a 2–2 tie.
 * Runs in O(1) — no retries.
 */
export function fallbackDistractors(
  answer: string,
  random: RandomSource,
): [string, string, string] {
  const n = answer.length;
  const i = random.int(0, n - 1);
  let j = random.int(0, n - 2);
  if (j >= i) j += 1;
  const x = similarOrNext(answer[i] ?? '0');
  const y = similarOrNext(answer[j] ?? '0');
  const d1 = setAt(answer, i, x);
  return [d1, setAt(answer, j, y), setAt(d1, j, y)];
}

export interface ChoiceGeneration {
  readonly options: ChoiceOptions;
  readonly fallbackUsed: boolean;
  readonly attempts: number;
  readonly check: OptionCheck;
}

export function generateChoiceOptions(
  answer: string,
  random: RandomSource,
  maxAttempts = MAX_SELECTION_ATTEMPTS,
): ChoiceGeneration {
  if (!/^[0-9]{2,8}$/.test(answer)) throw new RangeError('answer must be 2–8 ASCII digits');
  const pool = distractorCandidates(answer, random);
  let chosen: readonly string[] | null = null;
  let attempts = 0;
  if (pool.length >= 3) {
    for (let t = 0; t < maxAttempts; t++) {
      attempts = t + 1;
      const picked = shuffle(pool, random).slice(0, 3);
      const check = checkChoiceOptions(answer, [answer, ...picked]);
      // First half insists on R5 as well; second half accepts R1–R4.
      if (meetsRequired(check) && (check.r5 || t >= maxAttempts / 2)) {
        chosen = picked;
        break;
      }
    }
  }
  const fallbackUsed = chosen === null;
  const distractors = chosen ?? fallbackDistractors(answer, random);
  const ordered = shuffle([answer, ...distractors], random);
  const [a, b, c, d] = ordered;
  if (a === undefined || b === undefined || c === undefined || d === undefined)
    throw new Error('option generation produced fewer than 4 options');
  const options: ChoiceOptions = [a, b, c, d];
  return { options, fallbackUsed, attempts, check: checkChoiceOptions(answer, options) };
}
