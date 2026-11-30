/** Seeded RandomSource (Mulberry32). Deterministic for a given seed. */
import type { RandomSource } from './types';

const UINT32 = 4294967296;

export function normalizeSeed(seed: number): number {
  if (!Number.isFinite(seed)) throw new RangeError('Seed must be a finite number');
  return Math.trunc(seed) >>> 0;
}

export function createRandom(seed: number): RandomSource {
  const s = normalizeSeed(seed);
  let state = s;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / UINT32;
  };
  const int = (min: number, max: number): number => {
    if (!Number.isInteger(min) || !Number.isInteger(max) || max < min)
      throw new RangeError(`Invalid range [${min}, ${max}]`);
    return min + Math.floor(next() * (max - min + 1));
  };
  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) throw new RangeError('Cannot pick from an empty list');
    // Index is always in range; the non-null assertion is avoided by an explicit check.
    const item = items[int(0, items.length - 1)];
    if (item === undefined) throw new RangeError('Index out of range');
    return item;
  };
  return { seed: s, next, int, pick };
}

/** Fisher–Yates shuffle (returns a new array). */
export function shuffle<T>(items: readonly T[], random: RandomSource): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = random.int(0, i);
    const a = out[i];
    const b = out[j];
    if (a === undefined || b === undefined) continue;
    out[i] = b;
    out[j] = a;
  }
  return out;
}
