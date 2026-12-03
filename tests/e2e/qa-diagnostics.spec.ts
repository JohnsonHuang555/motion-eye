/**
 * Phase 2D-1 local QA diagnostics: off by default; once the tester enables it, the practice result
 * offers a CSV with one row per settled round — no shown numbers, no answers — and nothing is written
 * to localStorage except the setting itself.
 */
import { expect, test } from '@playwright/test';
import { readMovingTarget, waitForAnswering } from './helpers';
import { getDocument } from './local-db';

test('QA-1 off by default: no QA export on the result screen', async ({ page }) => {
  await page.goto('/practice');
  await page.getByTestId('preset-beginner').click();
  await page.getByTestId('practice-start').click();
  await readMovingTarget(page);
  await page.getByTestId('practice-pause').click();
  await page.getByTestId('pause-end').click();
  await expect(page.getByTestId('practice-result')).toBeVisible();
  await expect(page.getByTestId('qa-export')).toHaveCount(0);
});

test('QA-2 enabled → CSV with per-round timing, no answers, no storage writes', async ({
  page,
}) => {
  await page.goto('/settings');
  await page.getByTestId('settings-qa').locator('label').first().click();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('motion-eye:settings') ?? ''))
    .toContain('"qaDiagnostics":true');
  await page.goto('/practice');
  await page.getByTestId('preset-beginner').click();
  await page.getByTestId('practice-start').click();
  const shown: string[] = [];
  for (let i = 0; i < 2; i++) {
    const seen = await readMovingTarget(page);
    shown.push(seen);
    await waitForAnswering(page);
    await page.locator(`[data-option="${seen}"]`).click();
    await expect(page.getByTestId('feedback')).toBeVisible();
  }
  await page.getByTestId('practice-pause').click();
  await page.getByTestId('pause-end').click();
  await expect(page.getByTestId('qa-export')).toBeVisible();
  await page.getByTestId('qa-device').selectOption('desktop');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('qa-download').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(
    /^motion-eye-qa-\d{4}-\d{2}-\d{2}-qa-[a-z0-9]+\.csv$/,
  );
  const csv = Buffer.concat(await (await download.createReadStream()).toArray()).toString();
  expect(csv).toContain('# verification: local-unverified-qa');
  expect(csv).toContain('# mode: practice');
  const lines = csv.trim().split('\n');
  const header = lines.find((l) => !l.startsWith('#'))!.split(',');
  const rounds = lines
    .filter((l) => l.startsWith('round,'))
    .map((l) => Object.fromEntries(l.split(',').map((v, i) => [header[i], v])));
  expect(rounds).toHaveLength(2);
  for (const r of rounds) {
    expect(r.outcome).toBe('correct');
    expect(Number(r.actualTravelMs)).toBeGreaterThan(0);
    expect(Number(r.frames)).toBeGreaterThan(0);
  }
  // No column can carry the shown number or the answer: fixed numeric / enum columns only, and every
  // row has exactly the header's cells. (A 2-digit target may coincide with a timing value, so the
  // check is structural, not a substring search.)
  expect(header.join(',')).not.toMatch(
    /submitted|expected|answer(?!Mode|TimeMs)|content|option|key/i,
  );
  for (const r of rounds) {
    expect(Object.keys(r)).toHaveLength(header.length);
    for (const col of ['kind', 'answerMode', 'outcome', 'font', 'reason'])
      expect(shown).not.toContain(r[col]);
  }
  const keys = await page.evaluate(() => Object.keys(localStorage).sort());
  expect(keys.filter((k) => /qa/i.test(k))).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('motion-eye:records'))).toBeNull();
  expect(await getDocument(page, 'motion-eye:records')).toBeNull(); // debug runs: never stored
});
