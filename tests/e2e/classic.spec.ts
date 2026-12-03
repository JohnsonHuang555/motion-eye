import { expect, test } from '@playwright/test';
import {
  collectErrors,
  playOne,
  readMovingTarget,
  simulateHidden,
  waitForAnswering,
} from './helpers';
import { readStored, resetLocalData } from './local-db';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await resetLocalData(page);
});

test('1–3 home → play → countdown → target plays → answers open only afterwards', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Motion Eye/ })).toBeVisible();
  await page.getByTestId('start').click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByTestId('countdown')).toHaveText('3');
  await expect(page.getByTestId('countdown')).toHaveText('2');
  await expect(page.getByTestId('countdown')).toHaveText('1');
  const seen = await readMovingTarget(page);
  expect(seen).toMatch(/^[0-9]{2}$/);
  // While the target moves, no answer button exists.
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'PLAYING');
  await expect(page.locator('[data-option]')).toHaveCount(0);
  await waitForAnswering(page);
  await expect(page.locator('[data-option]')).toHaveCount(4);
  await expect(page.getByTestId('target')).toHaveText(''); // the answer is not left in the DOM
  expect(errors).toEqual([]);
});

test('4–7 choice judgements, three lives, result screen, retry', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/play');
  expect(await playOne(page, true)).toBe('correct');
  await expect(page.getByTestId('score')).toHaveText('100');
  expect(await playOne(page, false)).toBe('wrong');
  await expect(page.getByTestId('expected')).toBeVisible();
  await expect(page.getByTestId('lives')).toHaveAttribute('data-lives', '2');
  expect(await playOne(page, false)).toBe('wrong');
  expect(await playOne(page, false)).toBe('wrong');
  const result = page.getByTestId('result');
  await expect(result).toBeVisible();
  await expect(page.getByTestId('final-score')).toHaveText('100');
  await expect(page.getByTestId('result-correct')).toHaveText('1');
  await expect(page.getByTestId('result-accuracy')).toHaveText('25%');
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved');
  const stored = (await readStored<Record<string, any>>(page, 'motion-eye:records')) ?? {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(stored.version).toBe(2);
  expect(stored.lifetimeStats.totalGames).toBe(1);
  expect(stored.records).toHaveLength(1);
  await page.getByTestId('retry').click();
  await expect(page.getByTestId('countdown')).toHaveText('3');
  await expect(page.getByTestId('score')).toHaveText('0');
  expect(errors).toEqual([]);
});

test('8 reaching Lv.7 by play switches to typed answers', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/play');
  for (let i = 0; i < 12; i++) expect(await playOne(page, true)).toBe('correct');
  await expect(page.getByTestId('level')).toHaveText('Lv.7');
  await expect(page.getByTestId('mode-switch-notice')).toBeVisible();
  const seen = await readMovingTarget(page);
  expect(seen).toMatch(/^[0-9]{3}$/);
  expect(await waitForAnswering(page)).toBe('input');
  await expect(page.getByTestId('confirm')).toBeDisabled();
  await page.keyboard.press(seen[0]!);
  await page.keyboard.press(seen[1]!);
  await page.keyboard.press('Enter'); // incomplete → refused
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'ANSWERING');
  await page.keyboard.press(seen[2]!);
  await expect(page.getByTestId('confirm')).toBeEnabled();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('feedback')).toHaveAttribute('data-outcome', 'correct');
});

test('10 exit and re-enter starts a fresh run', async ({ page }) => {
  await page.goto('/play');
  await playOne(page, true);
  await page.getByTestId('exit').click();
  // The confirmation dialog never pauses a formal run; confirming interrupts it.
  await expect(page.getByTestId('exit-dialog')).toBeVisible();
  await page.getByTestId('exit-confirm').click();
  await expect(page.getByTestId('interrupted')).toHaveAttribute('data-reason', 'user-exit');
  await page.getByTestId('home-link').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('best-score-value')).toHaveText('尚無紀錄'); // interrupted run is not recorded
  await page.getByTestId('start').click();
  await expect(page.getByTestId('countdown')).toHaveText('3');
  await expect(page.getByTestId('score')).toHaveText('0');
});

test('11 route change mid-run cleans up (no stray timers, no errors)', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.getByTestId('start').click();
  await readMovingTarget(page); // a target is in flight
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await page.waitForTimeout(6000); // old timers would have fired by now
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('start')).toBeVisible();
  await expect(page.getByTestId('best-score-value')).toHaveText('尚無紀錄');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('countdown')).toHaveText('3');
  expect(errors).toEqual([]);
});

test('12 hiding the page aborts a formal run; a completed run survives it', async ({ page }) => {
  await page.goto('/play');
  await readMovingTarget(page);
  await simulateHidden(page);
  await expect(page.getByTestId('interrupted')).toHaveAttribute('data-reason', 'visibility-hidden');
  // Completed during the final feedback → the result is kept and saved.
  await page.goto('/play?lives=1&seed=3');
  expect(await playOne(page, false)).toBe('wrong');
  await simulateHidden(page);
  await expect(page.getByTestId('result')).toBeVisible();
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'skipped-debug'); // harness run → debug, not stored
});
