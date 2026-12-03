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

// Phase 2D-1 review (ADR-001): game data lives in IndexedDB. Every test starts with an empty in-memory
// IndexedDB (fake-indexeddb — a spec implementation, NOT a browser; real engines are covered by the
// multi-tab E2E) and fresh shared caches. localStorage data seeded by a test is migrated on first open,
// exactly like legacy data in the browser.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach } from 'vitest';
import { resetAppLocalDbForTests } from '@/features/game/infrastructure/storage/local-db-repository';
import { resetLocalDataStoreForTests } from '@/features/data/local-data-store';
import { resetDataChannelForTests } from '@/features/data/data-events';

beforeEach(() => {
  resetAppLocalDbForTests();
  resetLocalDataStoreForTests();
  resetDataChannelForTests();
  globalThis.indexedDB = new IDBFactory();
});
