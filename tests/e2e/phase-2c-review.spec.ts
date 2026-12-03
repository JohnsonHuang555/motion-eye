/**
 * Phase 2C Review Fixes — browser scenarios (production build + test harness). Seed data and storage
 * failures are injected into this test's own browser context only; nothing is exposed in production.
 */
import { expect, test, type Page } from '@playwright/test';
import { readMovingTarget, waitForAnswering } from './helpers';
import { deleteGameDb, getDocument } from './local-db';
import { seedPayload } from './seed-records';

async function seed(
  page: Page,
  extra: Record<string, string> = {},
  payload: unknown = seedPayload(),
) {
  await page.goto('/dev/storage-harness'); // same origin; does not open the game database
  await page.evaluate(
    ([p, more]) => {
      localStorage.setItem('motion-eye:records', p);
      for (const [k, v] of Object.entries(more)) localStorage.setItem(k, v);
    },
    [JSON.stringify(payload), extra] as const,
  );
  await deleteGameDb(page); // legacy data → migrated on the next page load (ADR-001)
}

async function answerChoice(page: Page) {
  const seen = await readMovingTarget(page);
  await waitForAnswering(page);
  await page.locator(`[data-option="${seen}"]`).click();
  await expect(page.getByTestId('feedback')).toBeVisible();
}

test('R-1 P1-03 rapid pause / resume never interrupts the practice or counts a voided round', async ({
  page,
}) => {
  await page.goto('/practice');
  await page.getByTestId('preset-beginner').click();
  await page.getByTestId('practice-start').click();
  await answerChoice(page);
  for (let i = 0; i < 6; i++) {
    await expect(page.getByTestId('game')).toHaveAttribute(
      'data-phase',
      /COUNTDOWN|READY|PLAYING|ANSWERING|FEEDBACK/,
    );
    await page.waitForTimeout(150 + i * 120); // lands in different phases
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'PAUSED');
    expect(await page.getByTestId('target').evaluate((el) => el.textContent)).toBe('');
    await page.getByTestId('pause-resume').click();
  }
  await expect(page.getByTestId('game')).not.toHaveAttribute('data-phase', 'INTERRUPTED');
  await answerChoice(page);
  await expect(page.getByTestId('practice-rounds-done')).toContainText('2 / 20');
  expect(await getDocument(page, 'motion-eye:records')).toBeNull();
});

test('R-2 P2-01 clearing practice data resets the practice setup without a reload', async ({
  page,
}) => {
  await page.goto('/practice');
  const defaults = await page.getByTestId('practice-summary').textContent();
  await page.getByTestId('preset-expert').click();
  const custom = await page.getByTestId('practice-summary').textContent();
  expect(custom).not.toBe(defaults);
  await page.locator('header a[href="/settings"]').first().click(); // client-side navigation
  await expect(page.getByTestId('settings')).toBeVisible();
  await page.getByTestId('data-clear-practice').click();
  await page.getByTestId('clear-confirm').click();
  await expect(page.getByTestId('clear-dialog')).toBeHidden();
  await page.evaluate(() => window.history.back()); // back to /practice inside the same document
  await expect(page.getByTestId('practice-setup')).toBeVisible();
  await expect(page.getByTestId('practice-summary')).toHaveText(defaults ?? '');
  expect(await page.evaluate(() => localStorage.getItem('motion-eye:practice:config'))).toBeNull();
});

test('R-3 P2-02 partial export needs confirmation and is marked in the file', async ({ page }) => {
  await seed(page, { 'motion-eye:settings': '{broken' });
  await page.goto('/settings');
  await page.getByTestId('data-export').click();
  await expect(page.getByTestId('export-partial')).toContainText('偏好設定');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('export-partial-continue').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^motion-eye-export-\d{4}-\d{2}-\d{2}\.json$/);
  const json = JSON.parse(
    await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString()),
  );
  expect(json).toMatchObject({
    completeness: 'partial',
    issues: [{ block: 'settings', kind: 'parse-error' }],
    verification: 'local-unverified',
    classic: { lifetimeStats: { totalGames: 12 } },
  });
  await expect(page.getByTestId('export-status')).toHaveAttribute('data-state', 'partial-done');
});

test('R-4 P2-02 a failed export downloads nothing, says so, and keeps the data', async ({
  page,
}) => {
  await seed(page);
  await page.goto('/settings');
  await page.getByTestId('data-clear-all').click();
  // test harness: make the game database unreadable in THIS context only (ADR-001)
  await page.evaluate(() => {
    IDBDatabase.prototype.transaction = () => {
      throw new DOMException('denied', 'UnknownError');
    };
  });
  let downloaded = false;
  page.on('download', () => (downloaded = true));
  await page.getByTestId('clear-export').click();
  const status = page.getByTestId('clear-dialog').getByTestId('export-status');
  await expect(status).toHaveAttribute('data-state', 'failed');
  await expect(status).toContainText('匯出失敗');
  await expect(page.getByTestId('clear-dialog')).toBeVisible(); // export never clears or closes
  await page.waitForTimeout(500);
  expect(downloaded).toBe(false);
  await page.getByTestId('clear-cancel').click();
  await page.reload();
  expect(await getDocument(page, 'motion-eye:records')).not.toBeNull();
});

test('R-5 P2-04 all versions + score sort shows the cross-ruleset notice', async ({ page }) => {
  await seed(page);
  await page.goto('/history');
  await page.getByTestId('history-sort').getByText('分數最高').click();
  await expect(page.getByTestId('history-cross-ruleset')).toHaveCount(0);
  await page.getByTestId('history-ruleset').selectOption('all');
  await expect(page.getByTestId('history-cross-ruleset')).toHaveText(
    '不同遊戲規則版本的難度與計分條件可能不同，分數僅供歷史紀錄參考。',
  );
  await expect(page.getByTestId('history-row').first()).toHaveAttribute('data-session', 'seed-12');
});

test('R-6 P1-01/P1-02 damaged metadata and lagging career stats → recovery notice, no crash', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const p = seedPayload() as { meta: object; lifetimeStats: Record<string, number> };
  await seed(
    page,
    {},
    {
      ...p,
      meta: { ...p.meta, recovery: { issues: 123 } },
      lifetimeStats: { ...p.lifetimeStats, totalPlaytimeMs: 1 },
    },
  );
  await page.goto('/profile');
  const notice = page.getByTestId('recovery-notice');
  await expect(notice).toHaveAttribute('data-state', 'partial');
  await expect(notice).toContainText('部分生涯統計可能比原本少');
  await expect(page.getByTestId('pf-games')).toContainText('12');
  await page.goto('/');
  await expect(page.getByTestId('best-score-value')).not.toHaveText('尚無紀錄');
  expect(errors).toEqual([]);
});
