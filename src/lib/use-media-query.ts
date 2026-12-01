'use client';
import { useSyncExternalStore } from 'react';

/**
 * Subscribes to a CSS media query. Server render and first hydration use `serverValue`.
 * Re-renders only when the query result flips (never per frame).
 */
export function useMediaQuery(query: string, serverValue = false): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

/** Same breakpoints as the `phone` and `land-short` variants in globals.css. */
export const NARROW_HUD_QUERY =
  '(max-width: 599.98px) and (orientation: portrait), (orientation: landscape) and (max-height: 500px)';
