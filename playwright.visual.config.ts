import { defineConfig, devices } from '@playwright/test';

/**
 * Deterministic screenshot CAPTURE (not pixel comparison) for design review — see
 * docs/PHASE_2B_UI_REVIEW.md §Visual regression. Writes PNGs to docs/screenshots/phase-2b/.
 * Fixed: viewport, locale (cookie), harness seeds/levels, fonts loaded, CSS animations disabled,
 * reduced motion for the decorative hero. Not fixed: the formal-run numbers (random seed by design).
 *
 *   pnpm screenshots
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
const executablePath = process.env.PW_CHROMIUM_EXECUTABLE || undefined;

export default defineConfig({
  testDir: './tests/visual',
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://127.0.0.1:${PORT}`,
    launchOptions: executablePath ? { executablePath } : {},
  },
  webServer: {
    command: `pnpm build && pnpm start -p ${PORT} -H 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}`,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    env: { NEXT_PUBLIC_ENABLE_TEST_HARNESS: 'true', NEXT_TELEMETRY_DISABLED: '1' },
  },
});
