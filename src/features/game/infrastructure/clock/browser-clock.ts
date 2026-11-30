/** Browser Clock + FrameScheduler: performance.now() (monotonic), setTimeout, requestAnimationFrame. */
import type { Cancel, Clock, FrameScheduler } from '../../domain/types';

export type BrowserClock = Clock & FrameScheduler;

export function createBrowserClock(): BrowserClock {
  return {
    now: () => performance.now(),
    wallNow: () => Date.now(),
    schedule(delayMs: number, callback: () => void): Cancel {
      const id = window.setTimeout(callback, Math.max(0, delayMs));
      return () => window.clearTimeout(id);
    },
    request(callback): Cancel {
      const id = window.requestAnimationFrame(callback);
      return () => window.cancelAnimationFrame(id);
    },
  };
}
