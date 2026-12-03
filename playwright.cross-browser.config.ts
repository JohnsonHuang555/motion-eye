import { defineConfig, devices } from '@playwright/test';

/**
 * Cross-browser SMOKE matrix (Phase 2D-1): a risk-based subset (tests/smoke) on Chromium, Firefox,
 * WebKit and two mobile EMULATIONS. Automated browser tests only — Playwright WebKit / mobile
 * emulation are not a real iPhone Safari or Android device (see docs/REAL_DEVICE_QA.md).
 *
 *   pnpm test:e2e:cross-browser
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
const executablePath = process.env.PW_CHROMIUM_EXECUTABLE || undefined;
const chromiumLaunch = executablePath ? { launchOptions: { executablePath } } : {};

export default defineConfig({
  testDir: './tests/smoke',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report-cross-browser' }]]
    : [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        ...chromiumLaunch,
      },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'mobile-chromium-emulation', use: { ...devices['Pixel 7'], ...chromiumLaunch } },
    { name: 'mobile-webkit-emulation', use: { ...devices['iPhone 14'] } },
  ],
  webServer: {
    command: `pnpm build && pnpm start -p ${PORT} -H 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}`,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    env: { NEXT_PUBLIC_ENABLE_TEST_HARNESS: 'true', NEXT_TELEMETRY_DISABLED: '1' },
  },
});
