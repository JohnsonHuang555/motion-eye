/**
 * Screenshot capture for Phase 2B design review (docs/screenshots/phase-2b/).
 * Each shot waits for a defined UI state (data-phase / test ids) — never for an arbitrary time —
 * and for fonts. Run with `pnpm screenshots` against a production build.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { readMovingTarget, simulateHidden, waitForAnswering } from '../e2e/helpers';
import { deleteGameDb } from '../e2e/local-db';

const OUT = 'docs/screenshots/phase-2b';
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

type Locale = 'zh-TW' | 'en';

async function open(
  browser: Browser,
  baseURL: string,
  viewport: { width: number; height: number },
  locale: Locale = 'zh-TW',
  mobile = false,
) {
  const ctx = await browser.newContext({
    viewport,
    hasTouch: mobile,
    isMobile: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
    reducedMotion: 'reduce', // decorative hero motion is static; game motion is unaffected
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

async function seed(page: Page, best: number) {
  await page.goto('/dev/storage-harness'); // same origin; does not open the game database
  await page.evaluate((s) => {
    localStorage.setItem(
      'motion-eye:records',
      JSON.stringify({
        version: 1,
        records: [
          {
            sessionId: 'seed',
            rulesetVersion: 'gbs-0.1',
            contentType: 'number',
            mode: 'classic',
            seed: 1,
            isDebug: false,
            finalScore: s,
            correctCount: 9,
            wrongCount: 3,
            timeoutCount: 1,
            totalAnswered: 12,
            accuracy: 0.75,
            highestPassedLevel: 5,
            reachedLevel: 5,
            maxCombo: 6,
            fastestSuccessfulBaseDurationMs: 1300,
            actualTravelDurationMs: 1500,
            gameDurationMs: 70_000,
            startedAt: Date.UTC(2026, 10, 30, 12),
            completedAt: Date.UTC(2026, 10, 30, 12) + 70_000,
          },
        ],
      }),
    );
  }, best);
  await deleteGameDb(page); // legacy data → migrated on the next page load (ADR-001)
}

/** Answers the current question (choice or typed), correctly or not. Returns the shown target. */
async function answer(page: Page, correct: boolean, tap = false) {
  const seen = await readMovingTarget(page);
  const mode = await waitForAnswering(page);
  if (mode === 'choice') {
    const opts = await page
      .locator('[data-option]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-option')!));
    const btn = page.locator(`[data-option="${correct ? seen : opts.find((o) => o !== seen)}"]`);
    await (tap ? btn.tap() : btn.click());
  } else {
    const v = correct ? seen : (seen[0] === '9' ? '0' : '9') + seen.slice(1);
    for (const d of v) await page.locator(`[data-key="${d}"]`).click();
    await page.getByTestId('confirm').click();
  }
  await expect(page.getByTestId('feedback')).toBeVisible();
  return seen;
}

async function finishFormalRun(page: Page) {
  await answer(page, true);
  for (let i = 0; i < 3; i++) await answer(page, false);
  await expect(page.getByTestId('result')).toBeVisible();
  await page.waitForTimeout(1200); // count-up and banner entrance finished
}

for (const [locale, dir] of [
  ['zh-TW', 'desktop'],
  ['en', 'en'],
] as const) {
  test(`${dir}: home, selection, tutorial`, async ({ browser, baseURL }) => {
    const { ctx, page } = await open(browser, baseURL!, DESKTOP, locale);
    await seed(page, 1250);
    await page.goto('/');
    await expect(page.getByTestId('best-score-value')).toHaveText(/1,250/);
    await shot(page, `${dir}/home`);
    await page.goto('/play/select');
    await shot(page, `${dir}/game-selection`);
    await page.goto('/tutorial');
    await expect(page.getByTestId('tutorial-card-intro')).toBeVisible();
    await shot(page, `${dir}/tutorial`);
    await ctx.close();
  });
}

test('desktop: countdown, playing, choice, feedback, level up', async ({ browser, baseURL }) => {
  const { ctx, page } = await open(browser, baseURL!, DESKTOP);
  await page.goto('/play?level=1&seed=21');
  await expect(page.getByTestId('countdown')).toHaveText('3');
  await shot(page, 'desktop/countdown');
  await readMovingTarget(page);
  await page.waitForTimeout(500);
  await shot(page, 'desktop/game-playing');
  await waitForAnswering(page);
  await shot(page, 'desktop/answer-choice');
  await ctx.close();
  const b = await open(browser, baseURL!, DESKTOP);
  await b.page.goto('/play?level=1&seed=21');
  await answer(b.page, true);
  await shot(b.page, 'desktop/feedback-correct');
  await answer(b.page, true); // 2nd correct → Lv.2
  await expect(b.page.getByTestId('chip-up')).toBeVisible();
  await shot(b.page, 'desktop/level-up');
  await answer(b.page, false);
  await shot(b.page, 'desktop/feedback-wrong');
  await readMovingTarget(b.page);
  await waitForAnswering(b.page);
  await expect(b.page.getByTestId('feedback')).toHaveAttribute('data-outcome', 'timeout', {
    timeout: 8000,
  });
  await shot(b.page, 'desktop/feedback-timeout');
  await b.ctx.close();
});

test('desktop: mode switch, typed answer, interrupted (zh + en)', async ({ browser, baseURL }) => {
  const { ctx, page } = await open(browser, baseURL!, DESKTOP);
  await page.goto('/play?level=6&seed=31');
  await answer(page, true);
  await answer(page, true);
  await expect(page.getByTestId('mode-switch-notice')).toBeVisible({ timeout: 10_000 });
  await shot(page, 'desktop/mode-switch');
  const seen = await readMovingTarget(page);
  await waitForAnswering(page);
  for (const d of seen.slice(0, 2)) await page.keyboard.press(d);
  await shot(page, 'desktop/answer-input');
  await simulateHidden(page);
  await expect(page.getByTestId('interrupted')).toBeVisible();
  await shot(page, 'desktop/interrupted');
  await ctx.close();
  const en = await open(browser, baseURL!, DESKTOP, 'en');
  await en.page.goto('/play?level=21&seed=5');
  const s2 = await readMovingTarget(en.page);
  await waitForAnswering(en.page);
  for (const d of s2.slice(0, 5)) await en.page.keyboard.press(d);
  await shot(en.page, 'en/answer-input');
  await simulateHidden(en.page);
  await expect(en.page.getByTestId('interrupted')).toBeVisible();
  await shot(en.page, 'en/interrupted');
  await en.ctx.close();
});

test('desktop: result (below best) and personal best; English result', async ({
  browser,
  baseURL,
}) => {
  const a = await open(browser, baseURL!, DESKTOP);
  await seed(a.page, 1250);
  await a.page.goto('/play');
  await finishFormalRun(a.page);
  await shot(a.page, 'desktop/game-result', true);
  await a.ctx.close();
  const b = await open(browser, baseURL!, DESKTOP);
  await seed(b.page, 50);
  await b.page.goto('/play');
  await finishFormalRun(b.page);
  await expect(b.page.getByTestId('new-best')).toHaveAttribute('data-saved', 'true');
  await shot(b.page, 'desktop/personal-best');
  await b.ctx.close();
  const c = await open(browser, baseURL!, DESKTOP, 'en');
  await seed(c.page, 50);
  await c.page.goto('/play');
  await finishFormalRun(c.page);
  await shot(c.page, 'en/game-result');
  await c.ctx.close();
});

test('mobile portrait pages and game', async ({ browser, baseURL }) => {
  const { ctx, page } = await open(browser, baseURL!, PHONE, 'zh-TW', true);
  await seed(page, 1250);
  await page.goto('/');
  await shot(page, 'mobile/home');
  await page.goto('/play/select');
  await shot(page, 'mobile/game-selection');
  await page.goto('/tutorial');
  await expect(page.getByTestId('tutorial-card-intro')).toBeVisible();
  await shot(page, 'mobile/tutorial');
  await page.goto('/play?level=1&seed=21');
  await readMovingTarget(page);
  await page.waitForTimeout(400);
  await shot(page, 'mobile/game-playing');
  await waitForAnswering(page);
  await shot(page, 'mobile/answer-choice');
  await page.goto('/play?level=7&seed=40');
  let seen = await readMovingTarget(page);
  await waitForAnswering(page);
  await page.locator(`[data-key="${seen[0]}"]`).tap();
  await shot(page, 'mobile/answer-input');
  await page.goto('/play?level=21&seed=11');
  seen = await readMovingTarget(page);
  await waitForAnswering(page);
  for (const d of seen) await page.locator(`[data-key="${d}"]`).tap();
  await shot(page, 'mobile/answer-input-8-digits');
  await ctx.close();
  const en = await open(browser, baseURL!, PHONE, 'en', true);
  await en.page.goto('/play?level=1&seed=21');
  await readMovingTarget(en.page);
  await waitForAnswering(en.page);
  await shot(en.page, 'en/mobile-answer-choice');
  await en.ctx.close();
});

test('mobile results: saved and save failed', async ({ browser, baseURL }) => {
  const a = await open(browser, baseURL!, PHONE, 'zh-TW', true);
  await seed(a.page, 1250);
  await a.page.goto('/play');
  await finishFormalRun(a.page);
  await shot(a.page, 'mobile/game-result', true);
  await a.ctx.close();
  const b = await open(browser, baseURL!, PHONE, 'zh-TW', true);
  await b.page.addInitScript(() => {
    // ADR-001: the browser refuses writing the records document (quota) in this context only
    for (const m of ['put', 'add'] as const) {
      const original = IDBObjectStore.prototype[m];
      IDBObjectStore.prototype[m] = function (this: IDBObjectStore, v: unknown, k?: IDBValidKey) {
        if (k === 'motion-eye:records') throw new DOMException('full', 'QuotaExceededError');
        return original.call(this, v, k);
      } as never;
    }
  });
  await b.page.goto('/play');
  await finishFormalRun(b.page);
  await expect(b.page.getByTestId('save-status')).toHaveAttribute('data-status', 'failed');
  await shot(b.page, 'mobile/game-result-save-failed', true);
  await b.ctx.close();
});

test('mobile landscape and small phone', async ({ browser, baseURL }) => {
  const land = await open(browser, baseURL!, { width: 844, height: 390 }, 'zh-TW', true);
  await land.page.goto('/play?level=1&seed=21');
  await readMovingTarget(land.page);
  await land.page.waitForTimeout(300);
  await shot(land.page, 'mobile/landscape-playing');
  await land.page.goto('/play?level=21&seed=11');
  const seen = await readMovingTarget(land.page);
  await waitForAnswering(land.page);
  for (const d of seen.slice(0, 5)) await land.page.locator(`[data-key="${d}"]`).tap();
  await shot(land.page, 'mobile/landscape-answer-input');
  await land.ctx.close();
  const small = await open(browser, baseURL!, { width: 360, height: 640 }, 'zh-TW', true);
  await small.page.goto('/play?level=21&seed=11');
  const s2 = await readMovingTarget(small.page);
  await waitForAnswering(small.page);
  for (const d of s2) await small.page.locator(`[data-key="${d}"]`).tap();
  await shot(small.page, 'mobile/small-mobile-input');
  await small.ctx.close();
});
