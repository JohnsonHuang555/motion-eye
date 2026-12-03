/**
 * Screenshot capture for the Phase 2D-1 Review Fixes (docs/screenshots/phase-2d1-review/): the storage
 * states the player can see after ADR-001. Faults (blocked / failing IndexedDB, a held transaction in
 * another tab, a clear from another tab) are injected only into each isolated browser context.
 * Review captures, NOT approved baselines (TD-05).
 *
 *   pnpm screenshots:2d1-review
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { playOne, readMovingTarget, waitForAnswering } from '../e2e/helpers';
import { deleteGameDb, putDocuments } from '../e2e/local-db';
import { seedPayload } from '../e2e/seed-records';
import { h, harness } from '../e2e/storage-harness-client';

const OUT = 'docs/screenshots/phase-2d1-review';
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

async function open(browser: Browser, baseURL: string, viewport: typeof DESKTOP, locale = 'zh-TW') {
  const mobile = viewport.width < 600;
  const ctx = await browser.newContext({
    viewport,
    hasTouch: mobile,
    isMobile: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'motion-eye-locale', value: locale, url: baseURL }]);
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

/** In-page fault: every IndexedDB open throws (storage unavailable / blocked by the browser). */
const NO_IDB = () => {
  IDBFactory.prototype.open = () => {
    throw new DOMException('denied', 'SecurityError');
  };
};
/** In-page fault: opening never finishes (stays "loading" until the open timeout). */
const HANGING_IDB = () => {
  IDBFactory.prototype.open = () => ({}) as IDBOpenDBRequest;
};
/** In-page fault: a write request fails (the transaction is rolled back). */
const FAILING_WRITES = () => {
  for (const m of ['put', 'add'] as const)
    IDBObjectStore.prototype[m] = () => {
      throw new DOMException('disk error', 'UnknownError');
    };
};

/** 1 correct + 3 wrong on the result screen; `beforeLast` runs once the last answer window is open. */
async function playToResult(page: Page, beforeLast?: () => Promise<void>) {
  await page.goto('/play');
  expect(await playOne(page, true)).toBe('correct');
  expect(await playOne(page, false)).toBe('wrong');
  expect(await playOne(page, false)).toBe('wrong');
  const seen = await readMovingTarget(page);
  await waitForAnswering(page);
  await beforeLast?.();
  const wrong = await page
    .locator('[data-option]')
    .evaluateAll(
      (els, s) => els.map((e) => e.getAttribute('data-option')).find((o) => o !== s),
      seen,
    );
  await page.locator(`[data-option="${wrong}"]`).click();
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 10_000 });
}

test('result: saving, failed, unavailable, cleared, uncertain', async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  // saving… — another tab holds a write transaction at game over
  {
    const { ctx, page } = await open(browser, baseURL!, DESKTOP);
    const other = await harness(ctx);
    await playToResult(page, async () => {
      void h(other, (api) => api.holdTransaction(6000)).catch(() => undefined);
      await other.waitForTimeout(200); // the hold is active before the final answer
    });
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'pending');
    await shot(page, 'desktop-result-saving');
    await ctx.close();
  }
  // save failed (write rolled back)
  {
    const { ctx, page } = await open(browser, baseURL!, PHONE);
    await page.goto('/');
    // wait until the first read (incl. the one-time migration) committed, then break writes
    await expect(page.getByTestId('best-score-value')).toHaveText('尚無紀錄');
    await page.evaluate(FAILING_WRITES);
    await page.getByTestId('start').click();
    await page.waitForURL('**/play');
    await page.evaluate(FAILING_WRITES);
    expect(await playOne(page, true)).toBe('correct');
    for (let i = 0; i < 3; i++) expect(await playOne(page, false)).toBe('wrong');
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'failed');
    await shot(page, 'mobile-result-save-failed', true);
    await ctx.close();
  }
  // storage unavailable
  {
    const { ctx, page } = await open(browser, baseURL!, PHONE);
    await page.addInitScript(NO_IDB);
    await playToResult(page);
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'failed');
    await shot(page, 'mobile-result-storage-unavailable', true);
    await ctx.close();
  }
  // records cleared in another tab during the run
  {
    const { ctx, page } = await open(browser, baseURL!, DESKTOP);
    const other = await harness(ctx);
    await playToResult(page, async () => {
      await h(other, (api) => api.clear(['classic']));
    });
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'failed');
    await shot(page, 'desktop-result-session-cleared');
    await ctx.close();
  }
  // uncertain — the transaction can no longer be aborted when its timeout fires
  {
    const { ctx, page } = await open(browser, baseURL!, PHONE, 'en');
    await page.addInitScript(() => {
      IDBTransaction.prototype.abort = () => {
        throw new DOMException('finished', 'InvalidStateError');
      };
    });
    const other = await harness(ctx);
    await playToResult(page, async () => {
      void h(other, (api) => api.holdTransaction(12000)).catch(() => undefined);
      await other.waitForTimeout(200);
    });
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'failed', {
      timeout: 15_000,
    });
    await shot(page, 'mobile-result-uncertain-en', true);
    await ctx.close();
  }
});

test('profile / history: loading, unavailable, migration failed, recovery notice', async ({
  browser,
  baseURL,
}) => {
  {
    const { ctx, page } = await open(browser, baseURL!, DESKTOP);
    await page.addInitScript(HANGING_IDB);
    await page.goto('/profile');
    await shot(page, 'desktop-profile-loading');
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, baseURL!, DESKTOP);
    await page.addInitScript(NO_IDB);
    await page.goto('/profile');
    await expect(page.getByTestId('profile-unavailable')).toBeVisible();
    await shot(page, 'desktop-profile-unavailable');
    await page.goto('/');
    await expect(page.getByTestId('best-score-value')).toBeVisible();
    await shot(page, 'desktop-home-records-unavailable');
    await ctx.close();
  }
  {
    // legacy data present, the one-time import fails → legacy kept, records "cannot be read" (retried)
    const { ctx, page } = await open(browser, baseURL!, PHONE);
    await page.goto('/dev/storage-harness');
    await page.evaluate(
      (p) => localStorage.setItem('motion-eye:records', p),
      JSON.stringify(seedPayload()),
    );
    await deleteGameDb(page);
    await page.addInitScript(FAILING_WRITES);
    await page.goto('/history');
    await expect(page.getByTestId('history-unavailable')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('motion-eye:records'))).not.toBeNull();
    await shot(page, 'mobile-history-migration-failed', true);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, baseURL!, DESKTOP);
    await page.goto('/dev/storage-harness');
    const p = seedPayload() as { meta: object };
    await putDocuments(page, {
      'motion-eye:records': JSON.stringify({
        ...p,
        meta: { ...p.meta, recovery: { issues: 123 } },
      }),
    });
    await page.goto('/profile');
    await expect(page.getByTestId('recovery-notice')).toBeVisible();
    await shot(page, 'desktop-profile-recovery-notice');
    await ctx.close();
  }
});

test('settings: partial clear, clear failed, export failed / partial, unavailable summary', async ({
  browser,
  baseURL,
}) => {
  const seeded = async (page: Page) => {
    await page.goto('/dev/storage-harness');
    await putDocuments(page, { 'motion-eye:records': JSON.stringify(seedPayload()) });
    await page.evaluate(() =>
      localStorage.setItem(
        'motion-eye:tutorial',
        JSON.stringify({ version: 1, status: 'completed', at: 1 }),
      ),
    );
  };
  // Clear All: database part fails, preferences cleared → partial
  {
    const { ctx, page } = await open(browser, baseURL!, DESKTOP);
    await seeded(page);
    await page.goto('/settings');
    await expect(page.getByTestId('settings-data-summary')).toContainText('正式場次');
    await page.evaluate(FAILING_WRITES);
    await page.getByTestId('data-clear-all').click();
    await page.getByTestId('clear-confirm').click();
    await expect(page.getByText('部分資料已清除')).toBeVisible();
    await shot(page, 'desktop-settings-partial-clear');
    await ctx.close();
  }
  // Clear Classic fails entirely
  {
    const { ctx, page } = await open(browser, baseURL!, PHONE);
    await seeded(page);
    await page.goto('/settings');
    await expect(page.getByTestId('settings-data-summary')).toContainText('正式場次');
    await page.evaluate(FAILING_WRITES);
    await page.getByTestId('data-clear-classic').click();
    await page.getByTestId('clear-confirm').click();
    await expect(page.getByText('資料無法刪除')).toBeVisible();
    await shot(page, 'mobile-settings-clear-failed');
    await ctx.close();
  }
  // Export: records unreadable → failed; summary says records cannot be read
  {
    const { ctx, page } = await open(browser, baseURL!, DESKTOP);
    await page.addInitScript(NO_IDB);
    await page.goto('/settings');
    await page.getByTestId('data-export').click();
    await expect(page.getByTestId('export-status')).toHaveAttribute('data-state', 'failed');
    await shot(page, 'desktop-settings-export-failed-unavailable', true);
    await ctx.close();
  }
  // Export partial (damaged practice history)
  {
    const { ctx, page } = await open(browser, baseURL!, DESKTOP, 'en');
    await seeded(page);
    await putDocuments(page, { 'motion-eye:practice:history': '{broken' });
    await page.goto('/settings');
    await page.getByTestId('data-export').click();
    await expect(page.getByTestId('export-partial')).toBeVisible();
    await shot(page, 'desktop-settings-export-partial-en', true);
    await ctx.close();
  }
});
