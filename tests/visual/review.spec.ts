/**
 * Screenshot capture for the Phase 2B review fixes (docs/screenshots/phase-2b-review/).
 * Captured from the running production build (test harness on). High values come from the
 * harness-only layout fixture (/dev/layout-fixture: static snapshot, no engine, nothing recorded).
 * These are review captures, NOT approved baselines.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { readMovingTarget, waitForAnswering } from '../e2e/helpers';

const OUT = 'docs/screenshots/phase-2b-review';

async function open(
  browser: Browser,
  baseURL: string,
  viewport: { width: number; height: number },
  mobile = false,
  locale: 'zh-TW' | 'en' = 'zh-TW',
) {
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

const HIGH = 'score=99999999&level=1000&combo=1999&lives=1';

test('desktop: Lv.7 notice, mode-switch ready, typed answer, exit dialog', async ({
  browser,
  baseURL,
}) => {
  const { ctx, page } = await open(browser, baseURL!, { width: 1440, height: 900 });
  await page.goto('/play?level=6&seed=12');
  for (let i = 0; i < 2; i++) {
    const seen = await readMovingTarget(page);
    await waitForAnswering(page);
    await page.locator(`[data-option="${seen}"]`).click();
    await expect(page.getByTestId('feedback')).toBeVisible();
  }
  await expect(page.getByTestId('mode-switch-notice')).toBeVisible();
  await shot(page, 'desktop-lv7-notice');
  await expect(page.getByTestId('mode-switch-notice')).toHaveCount(0, { timeout: 6_000 });
  await expect(page.getByTestId('fixation')).toHaveAttribute('data-visible', 'true');
  await shot(page, 'desktop-mode-switch-ready');
  const seen = await readMovingTarget(page);
  await waitForAnswering(page);
  for (const d of seen.slice(0, -1)) await page.keyboard.press(d);
  await shot(page, 'desktop-input-answer');
  await page.getByTestId('exit').focus();
  await page.keyboard.press('Enter'); // native activation: opens the dialog
  await expect(page.getByTestId('exit-dialog')).toBeVisible();
  await shot(page, 'desktop-exit-dialog');
  await ctx.close();
});

test('mobile: high-score HUD (360, 390, 640×360), 8-digit input, large-score result', async ({
  browser,
  baseURL,
}) => {
  for (const [name, vp] of [
    ['mobile-360-hud-high', { width: 360, height: 640 }],
    ['mobile-390-hud-high', { width: 390, height: 844 }],
    ['mobile-640x360-hud-high', { width: 640, height: 360 }],
  ] as const) {
    const { ctx, page } = await open(browser, baseURL!, vp, true);
    await page.goto(`/dev/layout-fixture?${HIGH}`);
    await expect(page.getByTestId('score')).toBeVisible();
    await shot(page, name);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, baseURL!, { width: 390, height: 844 }, true);
    await page.goto('/dev/layout-fixture?score=184250&level=21&combo=37&digits=8&input=0042810');
    await expect(page.getByTestId('input-slots')).toBeVisible();
    await shot(page, 'mobile-390-input-8-digits');
    await ctx.close();
  }
  for (const locale of ['zh-TW', 'en'] as const) {
    const { ctx, page } = await open(browser, baseURL!, { width: 360, height: 640 }, true, locale);
    await page.goto(`/dev/layout-fixture?view=result&${HIGH}`);
    await expect(page.getByTestId('final-score')).toHaveText('99,999,999');
    await shot(page, `mobile-360-result-large-score-${locale}`);
    await ctx.close();
  }
});

test('tutorial: normal intro and renderer error with retry', async ({ browser, baseURL }) => {
  const { ctx, page } = await open(browser, baseURL!, { width: 1440, height: 900 });
  await page.goto('/tutorial');
  await expect(page.getByTestId('tutorial-start')).toBeVisible();
  await shot(page, 'tutorial-normal');
  // Induce a real renderer failure: a target with no measurable size makes prepare() fail.
  await page.addStyleTag({ content: '[data-testid="target"]{display:none!important}' });
  await page.getByTestId('tutorial-start').click();
  await expect(page.getByTestId('tutorial-retry')).toBeVisible();
  await shot(page, 'tutorial-error-retry');
  await ctx.close();
});
