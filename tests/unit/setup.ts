import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
  if (typeof localStorage !== 'undefined') localStorage.clear();
});

// jsdom lacks matchMedia / ResizeObserver. Tests can override `window.__reducedMotion`.
if (typeof window !== 'undefined') {
  const w = window as unknown as { __reducedMotion?: boolean };
  window.matchMedia ??= ((query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? Boolean(w.__reducedMotion) : false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  afterEach(() => {
    w.__reducedMotion = false;
  });
}
