import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** Analysis scripts (Phase 2D-1): `pnpm balance:simulate`. Node environment, no browser, no storage. */
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'node',
    include: ['src/features/game/analysis/**/*.analysis.ts'],
    testTimeout: 600_000,
  },
});
