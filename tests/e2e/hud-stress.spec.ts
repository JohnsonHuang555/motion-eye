/**
 * P2-02 (Phase 2B review): HUD / result layout with extreme values, through the harness-only layout
 * fixture (static snapshot — no engine, nothing recorded). Viewport emulation in Chromium; this is not
 * a real-device test.
 */
import { expect, test, type Page } from '@playwright/test';
import { getDocument } from './local-db';

const VIEWPORTS = [
  [360, 640],
  [390, 844],
  [430, 932],
  [640, 360],
  [844, 390],
  [1440, 900],
] as const;
const STRESS = [
  [0, 1, 0],
  [8450, 7, 12],
  [999_999, 100, 199],
  [9_999_999, 300, 599],
  [99_999_999, 1000, 1999],
] as const;
const LOCALES = ['zh-TW', 'en'] as const;

type Box = { x: number; y: number; width: number; height: number };
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width - 0.5 &&
  b.x < a.x + a.width - 0.5 &&
  a.y < b.y + b.height - 0.5 &&
  b.y < a.y + a.height - 0.5;

async function setLocale(page: Page, locale: string) {
  await page.context().addCookies([
    {
      name: 'motion-eye-locale',
      value: locale,
      url: new URL(page.url() || 'http://127.0.0.1:3100').origin,
    },
  ]);
}

async function measure(page: Page) {
  return page.evaluate(() => {
    // Measure the settled layout: finish the score "bump" (a transient scale) and other UI animations.
    for (const a of document.getAnimations())
      if (a.effect?.getTiming().iterations !== Infinity) a.finish();
    const box = (sel: string) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      header: box('header[aria-label]'),
      parts: {
        exit: box('[data-testid="exit"]'),
        lives: box('[data-testid="lives"]'),
        level: box('[data-testid="level"]'),
        combo: box('[data-testid="combo"]'),
        score: box('[data-testid="score"]'),
      },
      stage: box('[data-testid="stage"]'),
    };
  });
}

for (const [w, h] of VIEWPORTS) {
  test(`HUD stress values fit at ${w}×${h} (zh-TW, en) — no overflow, no overlap, same stage`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    for (const locale of LOCALES) {
      await setLocale(page, locale);
      let baseline: Box | null = null;
      for (const [score, level, combo] of STRESS) {
        await page.goto(`/dev/layout-fixture?score=${score}&level=${level}&combo=${combo}&lives=1`);
        await expect(page.getByTestId('score')).toBeVisible();
        const m = await measure(page);
        const ctx = `${locale} ${w}×${h} score=${score} Lv.${level} combo=${combo}`;
        expect(m.scrollWidth, `horizontal overflow — ${ctx}`).toBeLessThanOrEqual(m.innerWidth);
        const parts = Object.entries(m.parts) as [string, Box | null][];
        for (const [name, b] of parts) {
          expect(b, `${name} missing — ${ctx}`).not.toBeNull();
          expect(b!.width, `${name} collapsed — ${ctx}`).toBeGreaterThan(4);
          expect(b!.x, `${name} off-screen left — ${ctx}`).toBeGreaterThanOrEqual(-0.5);
          expect(b!.x + b!.width, `${name} off-screen right — ${ctx}`).toBeLessThanOrEqual(w + 0.5);
        }
        for (let i = 0; i < parts.length; i++)
          for (let j = i + 1; j < parts.length; j++)
            expect(
              overlap(parts[i]![1]!, parts[j]![1]!),
              `${parts[i]![0]} overlaps ${parts[j]![0]} — ${ctx}`,
            ).toBe(false);
        // The full score is always available to assistive tech.
        await expect(page.getByTestId('score-full')).toContainText(
          new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'zh-TW').format(score),
        );
        // Stage size never depends on the values shown in the HUD.
        baseline ??= m.stage;
        expect(m.stage, `stage moved/resized — ${ctx}`).toEqual(baseline);
      }
    }
  });
}

for (const [w, h] of [
  [360, 640],
  [390, 844],
  [640, 360],
  [1440, 900],
] as const) {
  test(`result shows the full 99,999,999 score at ${w}×${h} without clipping`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' }); // skip the count-up
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    for (const locale of LOCALES) {
      await setLocale(page, locale);
      await page.goto('/dev/layout-fixture?view=result&score=99999999&level=1000&combo=1999');
      const el = page.getByTestId('final-score');
      await expect(el).toHaveText('99,999,999');
      const r = await el.evaluate((e) => {
        const b = e.getBoundingClientRect();
        return {
          left: b.left,
          right: b.right,
          clipped: e.scrollWidth > e.clientWidth + 1,
          docOverflow: document.documentElement.scrollWidth > window.innerWidth,
        };
      });
      expect(r.left).toBeGreaterThanOrEqual(0);
      expect(r.right).toBeLessThanOrEqual(w);
      expect(r.clipped).toBe(false);
      expect(r.docOverflow).toBe(false);
    }
  });
}

test('the layout fixture never writes player data', async ({ page }) => {
  await page.goto('/dev/layout-fixture?score=99999999&level=1000&combo=1999');
  await expect(page.getByTestId('score')).toBeVisible();
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys.filter((k) => k.startsWith('motion-eye:') && k !== 'motion-eye:tutorial')).toEqual(
    [],
  );
  expect(await getDocument(page, 'motion-eye:records')).toBeNull(); // nor in IndexedDB (ADR-001)
});
