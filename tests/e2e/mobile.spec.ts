import { expect, test } from '@playwright/test';
import { collectErrors, readMovingTarget, waitForAnswering } from './helpers';

test('9 @mobile eight-digit answer with the on-screen number pad', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/play?level=21&seed=11');
  const seen = await readMovingTarget(page);
  expect(seen).toMatch(/^[0-9]{8}$/);
  expect(await waitForAnswering(page)).toBe('input');
  const confirm = page.getByTestId('confirm');
  for (const d of seen.slice(0, 7)) await page.locator(`[data-key="${d}"]`).tap();
  await expect(confirm).toBeDisabled();
  await page.locator(`[data-key="${seen[7]}"]`).tap();
  await page.locator('[data-key="5"]').tap(); // 9th digit is ignored
  await expect(page.getByTestId('input-slots')).toHaveText(seen);
  await expect(confirm).toBeEnabled();
  // Everything needed to answer is on screen and finger-sized.
  const vp = page.viewportSize()!;
  for (const loc of [
    confirm,
    page.locator('[data-key="0"]'),
    page.locator('[data-key="backspace"]'),
  ]) {
    const box = (await loc.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  const slotsBox = (await page.getByTestId('input-slots').boundingBox())!;
  expect(slotsBox.x + slotsBox.width).toBeLessThanOrEqual(vp.width);
  await page.screenshot({ path: 'test-results/mobile-8-digits.png' });
  await confirm.tap();
  await expect(page.getByTestId('feedback')).toHaveAttribute('data-outcome', 'correct');
  expect(errors).toEqual([]);
});
