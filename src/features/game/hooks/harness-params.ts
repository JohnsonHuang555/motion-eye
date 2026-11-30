import { MAX_DIGITS } from '../domain/difficulty';
import type { StartOptions } from '../application/game-controller';

/**
 * Parses `/play` query parameters for the dev/E2E harness.
 * Any accepted parameter turns the run into a debug session (never recorded).
 */
export function parseHarnessParams(params: URLSearchParams, enabled: boolean): StartOptions {
  if (!enabled) return {};
  const out: {
    seed?: number;
    startLevel?: number;
    startLives?: number;
    forcedContents?: string[];
    isDebug?: boolean;
  } = {};
  const int = (k: string, min: number, max: number): number | undefined => {
    const raw = params.get(k);
    if (raw === null || !/^\d+$/.test(raw)) return undefined;
    const n = Number(raw);
    return n >= min && n <= max ? n : undefined;
  };
  const seed = int('seed', 0, 0xffffffff);
  const level = int('level', 1, 999);
  const lives = int('lives', 1, 3);
  const content = (params.get('content') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => new RegExp(`^[0-9]{2,${MAX_DIGITS}}$`).test(s));
  if (seed !== undefined) out.seed = seed;
  if (level !== undefined) out.startLevel = level;
  if (lives !== undefined) out.startLives = lives;
  if (content.length) out.forcedContents = content;
  if (Object.keys(out).length > 0) out.isDebug = true;
  return out;
}
