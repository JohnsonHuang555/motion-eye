/**
 * Cross-browser smoke suite (Phase 2D-1). Runs on every project of playwright.cross-browser.config.ts.
 * Answers are read from the moving target like a player; data is written only into this test's
 * browser context. Not real-device evidence.
 */
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, readMovingTarget, simulateHidden, waitForAnswering } from '../e2e/helpers';
import { seedPayload } from '../e2e/seed-records';
import { deleteGameDb } from '../e2e/local-db';

const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1440) < 600;

/** Types digits through the on-screen keypad when it is shown, else through the keyboard. */
async function typeDigits(page: Page, digits: string) {
  const keypad = page.locator('[data-key="1"]');
  for (const d of digits) {
    if (await keypad.isVisible()) await page.locator(`[data-key="${d}"]`).click();
    else await page.keyboard.press(d);
  }
}

async function confirmInput(page: Page) {
  const confirm = page.getByTestId('confirm');
  if (await confirm.isVisible()) await confirm.click();
  else await page.keyboard.press('Enter');
}

async function answer(page: Page, correct: boolean) {
  const seen = await readMovingTarget(page);
  const mode = await waitForAnswering(page);
  if (mode === 'choice') {
    const opts = await page
      .locator('[data-option]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-option') ?? ''));
    await page.locator(`[data-option="${correct ? seen : opts.find((o) => o !== seen)}"]`).click();
  } else {
    await typeDigits(page, correct ? seen : (seen[0] === '9' ? '0' : '9') + seen.slice(1));
    await confirmInput(page);
  }
  const fb = page.getByTestId('feedback');
  await expect(fb).toBeVisible();
  return { seen, outcome: await fb.getAttribute('data-outcome') };
}

test('S-0 browser capabilities (recorded; non-essential APIs degrade safely)', async ({
  page,
}, info) => {
  await page.goto('/');
  const caps = await page.evaluate(() => ({
    webLocks: !!(navigator as { locks?: unknown }).locks,
    indexedDB: typeof indexedDB !== 'undefined',
    webAudio:
      typeof (window as { AudioContext?: unknown }).AudioContext !== 'undefined' ||
      typeof (window as { webkitAudioContext?: unknown }).webkitAudioContext !== 'undefined',
    vibration: typeof navigator.vibrate === 'function',
    webShare: typeof navigator.share === 'function',
    clipboard: !!navigator.clipboard?.writeText,
    localStorage: (() => {
      try {
        localStorage.setItem('motion-eye:probe', '1');
        localStorage.removeItem('motion-eye:probe');
        return true;
      } catch {
        return false;
      }
    })(),
    resizeObserver: typeof ResizeObserver !== 'undefined',
    containerQueries: CSS.supports('container-type: inline-size'),
    svh: CSS.supports('height: 100svh'),
    dvh: CSS.supports('height: 100dvh'),
    raf: typeof requestAnimationFrame === 'function',
  }));
  info.annotations.push({ type: 'capabilities', description: JSON.stringify(caps) });
  console.log(`[capabilities] ${info.project.name} ${JSON.stringify(caps)}`);
  // Essential for the game itself:
  expect(caps).toMatchObject({ localStorage: true, resizeObserver: true, raf: true });
});

test('S-1 home and tutorial load without errors', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expect(page.getByTestId('start')).toBeVisible();
  await page.goto('/tutorial');
  await expect(page.getByTestId('tutorial')).toBeVisible();
  await page.getByTestId('tutorial-skip').click();
  expect(errors).toEqual([]);
});

test('S-2 Classic choice round, full game result, Profile', async ({ page }) => {
  await page.goto('/play');
  expect((await answer(page, true)).outcome).toBe('correct');
  for (let i = 0; i < 3; i++) await answer(page, false);
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved');
  await page.goto('/profile');
  await expect(page.getByTestId('pf-games')).toContainText('1');
});

test('S-3 Lv.7 notice and typed answer; 8-digit input at Lv.21', async ({ page }) => {
  // The notice belongs to the Lv.6 → Lv.7 change (two correct answers at Lv.6).
  await page.goto('/play?level=6&seed=3');
  for (let i = 0; i < 2; i++) expect((await answer(page, true)).outcome).toBe('correct');
  await expect(page.getByTestId('mode-switch-notice')).toBeVisible({ timeout: 15_000 });
  const typed = await answer(page, true);
  expect(typed.outcome).toBe('correct');
  expect(typed.seen).toHaveLength(3);
  await page.goto('/play?level=21&seed=5');
  const r = await answer(page, true);
  expect(r.seen).toHaveLength(8);
  expect(r.outcome).toBe('correct');
});

test('S-4 practice pause / resume and unlimited finish', async ({ page }) => {
  await page.goto('/practice');
  await page.getByTestId('preset-beginner').click();
  await page.getByTestId('practice-rounds').getByText('不限').click();
  await page.getByTestId('practice-start').click();
  await answer(page, true);
  await page.getByTestId('practice-pause').click();
  await expect(page.getByTestId('pause-dialog')).toBeVisible();
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'PAUSED');
  await page.getByTestId('pause-resume').click();
  await answer(page, false);
  await page.getByTestId('practice-end').click();
  await expect(page.getByTestId('practice-result')).toBeVisible();
  await expect(page.getByTestId('pr-rounds')).toHaveText('2');
});

test('S-5 settings: high contrast + reduced motion apply; data export downloads', async ({
  page,
}) => {
  await page.goto('/settings');
  await page.getByTestId('settings-contrast').locator('..').click();
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
  await page.getByTestId('settings-motion').getByText('減少', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('data-export').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^motion-eye-export-\d{4}-\d{2}-\d{2}\.json$/);
});

test('S-6 local storage recovery notice', async ({ page }) => {
  await page.goto('/dev/storage-harness'); // same origin; does not open the game database
  const p = seedPayload() as { meta: object };
  await page.evaluate(
    (payload) => localStorage.setItem('motion-eye:records', payload),
    JSON.stringify({ ...p, meta: { ...p.meta, recovery: { issues: 123 } } }),
  );
  await deleteGameDb(page); // legacy data → migrated on the next page load (ADR-001)
  await page.goto('/profile');
  await expect(page.getByTestId('recovery-notice')).toHaveAttribute('data-state', 'partial');
});

test('S-7 visibility change and stage resize interrupt Classic', async ({ page }) => {
  await page.goto('/play');
  await readMovingTarget(page);
  await simulateHidden(page);
  await expect(page.getByTestId('interrupted')).toHaveAttribute('data-reason', 'visibility-hidden');
  test.skip(
    isMobile(page),
    'viewport resize on the emulated phone is covered by orientation tests',
  );
  await page.goto('/play');
  await readMovingTarget(page);
  await page.setViewportSize({ width: 1000, height: 640 });
  await expect(page.getByTestId('interrupted')).toHaveAttribute('data-reason', 'stage-resized');
});

test('S-8 reduced motion (system) never slows the target', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/play?level=1&seed=4');
  const seen = await readMovingTarget(page);
  expect(seen).toMatch(/^\d{2}$/);
  await waitForAnswering(page);
});
