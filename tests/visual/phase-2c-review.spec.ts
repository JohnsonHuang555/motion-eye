/**
 * Screenshot capture for the Phase 2C Review Fixes (docs/screenshots/phase-2c-review/) from the
 * running production build. Seed data and simulated storage failures exist only in each isolated
 * browser context (test harness) — never in a real player's storage, never in production code.
 * These are review captures, NOT approved baselines (TD-05).
 *
 *   pnpm screenshots:2c-review
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { readMovingTarget, waitForAnswering } from '../e2e/helpers';
import { seedPayload } from '../e2e/seed-records';
import { deleteGameDb } from '../e2e/local-db';

const OUT = 'docs/screenshots/phase-2c-review';
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

async function open(browser: Browser, baseURL: string, viewport: typeof DESKTOP, mobile = false) {
  const ctx = await browser.newContext({
    viewport,
    hasTouch: mobile,
    isMobile: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'motion-eye-locale', value: 'zh-TW', url: baseURL }]);
  return { ctx, page: await ctx.newPage() };
}

async function shot(page: Page, name: string, fullPage = false) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: `${OUT}/${name}.png`,
    fullPage,
    animations: 'disabled',
    caret: 'hide',
  });
}

async function seed(
  page: Page,
  payload: unknown = seedPayload(),
  extra: Record<string, string> = {},
) {
  await page.goto('/dev/storage-harness'); // same origin; does not open the game database
  await page.evaluate(
    ([p, more]) => {
      localStorage.clear(); // isolated screenshot context only
      if (p !== null) localStorage.setItem('motion-eye:records', p);
      for (const [k, v] of Object.entries(more)) localStorage.setItem(k, v);
    },
    [
      payload === null ? null : typeof payload === 'string' ? payload : JSON.stringify(payload),
      extra,
    ] as const,
  );
  await deleteGameDb(page); // legacy data → migrated on the next page load (ADR-001)
}

/** Damaged metadata + lagging career totals → partial recovery (P1-01 / P1-02). */
function damagedPayload() {
  const p = seedPayload() as { meta: object; lifetimeStats: Record<string, number> };
  return {
    ...p,
    meta: { ...p.meta, recovery: { issues: 123 } },
    lifetimeStats: { ...p.lifetimeStats, totalPlaytimeMs: 1 },
  };
}

/** Test harness: the game database cannot be read in this page (export failure, ADR-001). */
const failReads = (page: Page) =>
  page.evaluate(() => {
    IDBDatabase.prototype.transaction = () => {
      throw new DOMException('denied', 'UnknownError');
    };
  });

async function startPractice(page: Page) {
  await page.goto('/practice');
  await page.getByTestId('preset-intermediate').click();
  await page.getByTestId('practice-start').click();
}

test('desktop: review states', async ({ browser, baseURL }) => {
  const { ctx, page } = await open(browser, baseURL!, DESKTOP);
  await startPractice(page);
  await readMovingTarget(page);
  await waitForAnswering(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause-dialog')).toBeVisible();
  await shot(page, 'desktop-practice-paused');
  await page.getByTestId('pause-resume').click();
  await expect(page.getByTestId('countdown')).toBeVisible();
  await shot(page, 'desktop-practice-resumed');
  await page.getByTestId('practice-pause').click();
  await page.getByTestId('pause-end').click();

  await seed(page, damagedPayload());
  await page.goto('/profile');
  await expect(page.getByTestId('recovery-notice')).toHaveAttribute('data-state', 'partial');
  await shot(page, 'desktop-profile-partial-recovery');

  await seed(page, '{"version":2,"records":[');
  await page.goto('/profile');
  await expect(page.getByTestId('recovery-notice')).toHaveAttribute('data-state', 'unrecoverable');
  await shot(page, 'desktop-profile-unrecoverable');

  await seed(page);
  await page.goto('/history');
  await page.getByTestId('history-sort').getByText('分數最高').click();
  await page.getByTestId('history-ruleset').selectOption('all');
  await expect(page.getByTestId('history-cross-ruleset')).toBeVisible();
  await shot(page, 'desktop-history-cross-ruleset-warning');

  await page.goto('/settings');
  await page.getByTestId('data-clear-practice').click();
  await expect(page.getByTestId('clear-dialog')).toBeVisible();
  await shot(page, 'desktop-clear-practice-confirmation');
  await page.getByTestId('clear-cancel').click();

  await seed(page, seedPayload(), { 'motion-eye:settings': '{broken' });
  await page.goto('/settings');
  await page.getByTestId('data-export').click();
  await expect(page.getByTestId('export-partial')).toBeVisible();
  await page.getByTestId('export-partial').scrollIntoViewIfNeeded();
  await shot(page, 'desktop-export-partial-confirmation');

  await seed(page);
  await page.goto('/settings');
  await failReads(page);
  await page.getByTestId('data-export').click();
  await expect(page.getByTestId('export-status')).toHaveAttribute('data-state', 'failed');
  await page.getByTestId('export-status').scrollIntoViewIfNeeded();
  await shot(page, 'desktop-export-failed');
  await ctx.close();
});

test('mobile: review states', async ({ browser, baseURL }) => {
  const { ctx, page } = await open(browser, baseURL!, PHONE, true);
  await startPractice(page);
  await readMovingTarget(page);
  await page.getByTestId('practice-pause').tap();
  await expect(page.getByTestId('pause-dialog')).toBeVisible();
  await shot(page, 'mobile-practice-pause');
  await page.getByTestId('pause-end').tap();
  await expect(page.getByTestId('practice-result')).toBeVisible();
  await shot(page, 'mobile-practice-result', true);

  await seed(page, damagedPayload());
  await page.goto('/profile');
  await expect(page.getByTestId('recovery-notice')).toBeVisible();
  await shot(page, 'mobile-profile-recovery-notice');

  await page.goto('/settings');
  await page.getByTestId('data-clear-all').tap();
  await expect(page.getByTestId('clear-dialog')).toBeVisible();
  await shot(page, 'mobile-clear-data-confirmation');
  await failReads(page);
  await page.getByTestId('clear-export').tap();
  await expect(page.getByTestId('clear-dialog').getByTestId('export-status')).toHaveAttribute(
    'data-state',
    'failed',
  );
  await page.getByTestId('clear-dialog').getByTestId('export-status').scrollIntoViewIfNeeded();
  await shot(page, 'mobile-export-failed');
  await ctx.close();
});
