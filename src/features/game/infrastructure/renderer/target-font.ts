/**
 * Target Font Policy (P2-02).
 *
 * The moving number must keep one font for its whole flight — a font swap mid-flight changes the
 * width the motion plan was computed with. So the renderer decides ONCE per session which font the
 * target uses, before measuring:
 *
 * - `primary`  — the bundled digit font has loaded (checked/loaded during the countdown).
 * - `fallback` — loading failed or did not finish within the timeout. The target then gets an explicit
 *   fallback stack that does NOT contain the primary family, so a late load cannot swap it mid-flight.
 *
 * The decision never waits forever (timeout), its timer is cleared when settled/cancelled, and a stale
 * decision of an earlier session is ignored by the renderer (generation check).
 */
import type { Cancel } from '../../domain/types';

export type FontChoice = 'primary' | 'fallback';

export interface FontLoader {
  /** True when the primary font is already usable (no waiting needed). */
  isLoaded(): boolean;
  /** Resolves true when the primary font became usable, false when it cannot be loaded. */
  load(): Promise<boolean>;
}

export interface TargetFontConfig {
  readonly loader: FontLoader;
  readonly schedule: (delayMs: number, cb: () => void) => Cancel;
  readonly timeoutMs?: number;
  /** CSS font-family for each choice (the fallback must not include the primary family). */
  readonly primaryFamily: string;
  readonly fallbackFamily: string;
}

export const FONT_TIMEOUT_MS = 2000;
/** Font spec of the moving target (size/weight must match the target element). */
export const TARGET_FONT = '700 112px "JetBrains Mono Variable"';
export const TARGET_PRIMARY_FAMILY = '"JetBrains Mono Variable"';
export const TARGET_FALLBACK_FAMILY =
  'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace';
const DIGITS = '0123456789';

export interface FontDecision {
  readonly promise: Promise<FontChoice>;
  cancel(): void;
}

/** Starts a bounded font decision. Settles exactly once; the timeout is always released. */
export function decideFont(config: TargetFontConfig): FontDecision {
  let cancelTimer: Cancel | null = null;
  let settled = false;
  let resolveChoice: (c: FontChoice) => void = () => undefined;
  const promise = new Promise<FontChoice>((r) => (resolveChoice = r));
  const settle = (c: FontChoice) => {
    if (settled) return;
    settled = true;
    cancelTimer?.();
    cancelTimer = null;
    resolveChoice(c);
  };

  let loaded = false;
  try {
    loaded = config.loader.isLoaded();
  } catch {
    loaded = false;
  }
  if (loaded) settle('primary');
  else {
    cancelTimer = config.schedule(config.timeoutMs ?? FONT_TIMEOUT_MS, () => settle('fallback'));
    let loading: Promise<boolean>;
    try {
      loading = config.loader.load();
    } catch {
      loading = Promise.resolve(false);
    }
    loading.then(
      (ok) => settle(ok ? 'primary' : 'fallback'),
      () => settle('fallback'),
    );
  }
  return {
    promise,
    cancel: () => {
      cancelTimer?.();
      cancelTimer = null;
    },
  };
}

/** document.fonts-based loader for a font spec such as `700 112px "JetBrains Mono Variable"`. */
export function documentFontLoader(fontSpec: string): FontLoader {
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
  return {
    isLoaded: () => {
      if (!fonts) return false;
      // `check` is true for undeclared families too, so also require a loaded matching face.
      return fonts.check(fontSpec, DIGITS) && hasLoadedFace(fonts, fontSpec);
    },
    load: async () => {
      if (!fonts) return false;
      const faces = await fonts.load(fontSpec, DIGITS);
      return faces.some((f) => f.status === 'loaded');
    },
  };
}

function hasLoadedFace(fonts: FontFaceSet, fontSpec: string): boolean {
  const family = /"([^"]+)"/.exec(fontSpec)?.[1];
  if (!family) return false;
  let found = false;
  fonts.forEach((f) => {
    if (f.family.replace(/["']/g, '') === family && f.status === 'loaded') found = true;
  });
  return found;
}
