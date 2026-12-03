/**
 * Screenshot capture for Phase 2C (docs/screenshots/phase-2c/) from the running production build.
 * Seed data goes into each isolated browser context only — never into a real player's records.
 * These are review captures, NOT approved baselines (TD-05).
 *
 *   pnpm screenshots            # all captures (Phase 2B + review + Phase 2C)
 *   pnpm screenshots:2c         # Phase 2C only
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { readMovingTarget, waitForAnswering } from '../e2e/helpers';
import { seedPayload } from '../e2e/seed-records';
import { deleteGameDb } from '../e2e/local-db';

const OUT = 'docs/screenshots/phase-2c';
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

async function open(
  browser: Browser,
  baseURL: string,
  viewport: { width: number; height: number },
  { mobile = false, locale = 'zh-TW' as 'zh-TW' | 'en' } = {},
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

async function seed(page: Page, payload: unknown = seedPayload(), practice = true) {
  await page.goto('/dev/storage-harness'); // same origin; does not open the game database
  await page.evaluate(
    ([p, withPractice]) => {
      localStorage.setItem('motion-eye:records', p);
      if (withPractice)
        localStorage.setItem(
          'motion-eye:practice:history',
          JSON.stringify({
            version: 1,
            sessions: [
              {
                version: 1,
                id: 'practice-seed-1',
                startedAt: Date.UTC(2026, 10, 30, 9),
                completedAt: Date.UTC(2026, 10, 30, 9, 3),
                config: {
                  version: 1,
                  contentType: 'number',
                  baseDurationMs: 970,
                  digits: 4,
                  direction: 'random',
                  height: 'random',
                  answerMode: 'input',
                  timer: 'standard',
                  customAnswerSeconds: 8,
                  roundLimit: 20,
                  sourceLevel: null,
                },
                rounds: 20,
                correct: 15,
                wrong: 3,
                timeouts: 2,
                accuracy: 0.75,
                maxStreak: 7,
                averageResponseMs: 2140,
                submitted: 18,
                effectiveMs: 151_000,
                pausedMs: 12_000,
                endedBy: 'limit',
              },
            ],
          }),
        );
    },
    [JSON.stringify(payload), practice] as const,
  );
  await deleteGameDb(page); // legacy data → migrated on the next page load (ADR-001)
}

async function setup(page: Page, preset: string, fastest = true) {
  await page.goto('/practice');
  await page.getByTestId(preset).click();
  if (fastest) {
    await page.getByTestId('practice-speed').focus();
    await page.keyboard.press('Home');
  }
}

test('desktop: practice settings, playing, choice, input, paused, result', async ({
  browser,
  baseURL,
}) => {
  const { ctx, page } = await open(browser, baseURL!, DESKTOP);
  await setup(page, 'preset-intermediate', false);
  await shot(page, 'desktop-practice-settings', true);
  await page.getByTestId('practice-start').click();
  await readMovingTarget(page);
  await shot(page, 'desktop-practice-playing');
  await waitForAnswering(page);
  await shot(page, 'desktop-practice-choice');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause-dialog')).toBeVisible();
  await shot(page, 'desktop-practice-paused');
  await page.getByTestId('pause-end').click();

  await setup(page, 'preset-advanced', false);
  await page.getByTestId('practice-rounds').getByText('10', { exact: true }).click();
  await page.getByTestId('practice-start').click();
  const seen = await readMovingTarget(page);
  await waitForAnswering(page);
  for (const d of seen.slice(0, 2)) await page.keyboard.press(d);
  await shot(page, 'desktop-practice-input');
  for (const d of seen.slice(2)) await page.keyboard.press(d);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('feedback')).toBeVisible();
  await page.getByTestId('practice-end').click();
  await expect(page.getByTestId('practice-result')).toBeVisible();
  await shot(page, 'desktop-practice-result', true);
  await ctx.close();
});

test('desktop: profile empty / with data, charts, history, detail, settings, how-to, clear', async ({
  browser,
  baseURL,
}) => {
  const { ctx, page } = await open(browser, baseURL!, DESKTOP);
  await page.goto('/profile');
  await expect(page.getByTestId('profile-empty')).toBeVisible();
  await shot(page, 'desktop-profile-empty');
  await seed(page);
  await page.goto('/profile');
  await expect(page.getByTestId('profile-bests')).toBeVisible();
  await shot(page, 'desktop-profile-with-data', true);
  await page.getByTestId('profile-charts').screenshot({
    path: `${OUT}/desktop-progress-charts.png`,
    animations: 'disabled',
  });
  await page.goto('/history');
  await expect(page.getByTestId('history-row').first()).toBeVisible();
  await shot(page, 'desktop-history', true);
  await page.getByTestId('history-row').first().click();
  await expect(page.getByTestId('history-detail')).toBeVisible();
  await shot(page, 'desktop-history-detail');
  await page.keyboard.press('Escape');
  await page.goto('/settings');
  await shot(page, 'desktop-settings', true);
  await page.getByTestId('data-clear-all').click();
  await expect(page.getByTestId('clear-dialog')).toBeVisible();
  await shot(page, 'desktop-data-clear-confirmation');
  await page.getByTestId('clear-cancel').click();
  await page.goto('/how-to-play');
  await shot(page, 'desktop-how-to-play', true);
  await ctx.close();
});

test('mobile: practice settings, 8 digits, pause, result, profile, history, settings, how-to', async ({
  browser,
  baseURL,
}) => {
  const { ctx, page } = await open(browser, baseURL!, PHONE, { mobile: true });
  await setup(page, 'preset-extreme', false);
  await shot(page, 'mobile-practice-settings', true);
  await page.getByTestId('practice-start').tap();
  const seen = await readMovingTarget(page);
  await waitForAnswering(page);
  for (const d of seen.slice(0, 6)) await page.locator(`[data-key="${d}"]`).tap();
  await shot(page, 'mobile-practice-input-8-digits');
  await page.getByTestId('practice-pause').tap();
  await expect(page.getByTestId('pause-dialog')).toBeVisible();
  await shot(page, 'mobile-practice-pause');
  await page.getByTestId('pause-end').tap();
  await expect(page.getByTestId('practice-result')).toBeVisible();
  await shot(page, 'mobile-practice-result', true);
  await seed(page);
  for (const [path, name] of [
    ['/profile', 'mobile-profile'],
    ['/history', 'mobile-history'],
    ['/settings', 'mobile-settings'],
    ['/how-to-play', 'mobile-how-to-play'],
  ] as const) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await shot(page, name, true);
  }
  await ctx.close();
});

test('extra: English pages, landscape practice, recovery notice, large numbers', async ({
  browser,
  baseURL,
}) => {
  {
    const { ctx, page } = await open(browser, baseURL!, DESKTOP, { locale: 'en' });
    await seed(page);
    for (const [path, name] of [
      ['/practice', 'en-practice-settings'],
      ['/profile', 'en-profile'],
      ['/settings', 'en-settings'],
      ['/how-to-play', 'en-how-to-play'],
    ] as const) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await shot(page, name, true);
    }
    await ctx.close();
  }
  {
    const { ctx, page } = await open(
      browser,
      baseURL!,
      { width: 844, height: 390 },
      { mobile: true },
    );
    await setup(page, 'preset-advanced', false);
    await page.getByTestId('practice-start').tap();
    await readMovingTarget(page);
    await waitForAnswering(page);
    await shot(page, 'mobile-landscape-practice');
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, baseURL!, DESKTOP);
    const damaged = seedPayload() as Record<string, unknown>;
    const life = damaged.lifetimeStats as Record<string, number>;
    damaged.lifetimeStats = { ...life, totalTimeout: life.totalWrong! + 99 }; // invalid block
    await seed(page, damaged, false);
    await page.goto('/profile');
    await expect(page.getByTestId('recovery-notice')).toBeVisible();
    await shot(page, 'storage-recovery-notice');
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, baseURL!, PHONE, { mobile: true });
    await seed(page, seedPayload(12, 83_333), false);
    await page.goto('/profile');
    await expect(page.getByTestId('profile-bests')).toBeVisible();
    await shot(page, 'large-number-statistics', true);
    await ctx.close();
  }
});
