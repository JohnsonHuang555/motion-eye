/**
 * Phase 2A review fixes — E2E regressions (records schema V2, ruleset bests, stage lifecycle,
 * save failure). Formal runs only (no harness), so results are really stored.
 */
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, playOne, readMovingTarget, simulateHidden } from './helpers';
import { deleteGameDb, readStored, resetLocalData } from './local-db';

const KEY = 'motion-eye:records';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await resetLocalData(page);
});

/** 1 correct + 3 wrong = a formal run worth 100 points. */
async function playFormalRun(page: Page, onFinalFeedback?: () => Promise<void>) {
  expect(await playOne(page, true)).toBe('correct');
  expect(await playOne(page, false)).toBe('wrong');
  expect(await playOne(page, false)).toBe('wrong');
  expect(await playOne(page, false)).toBe('wrong');
  await onFinalFeedback?.();
  await expect(page.getByTestId('result')).toBeVisible();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const stored = (page: Page) => readStored<any>(page, KEY);

test('home shows the current-ruleset best; older-ruleset records are kept but not shown', async ({
  page,
}) => {
  const errors = collectErrors(page);
  // A V1 payload written by an older ruleset (e.g. before a balance update).
  await page.evaluate((k) => {
    localStorage.setItem(
      k,
      JSON.stringify({
        version: 1,
        records: [
          {
            sessionId: 'legacy-1',
            rulesetVersion: 'gbs-0.0',
            contentType: 'number',
            mode: 'classic',
            seed: 1,
            isDebug: false,
            finalScore: 99999,
            correctCount: 10,
            wrongCount: 3,
            timeoutCount: 0,
            totalAnswered: 13,
            accuracy: 10 / 13,
            highestPassedLevel: 6,
            reachedLevel: 6,
            maxCombo: 10,
            fastestSuccessfulBaseDurationMs: 1000,
            actualTravelDurationMs: 1100,
            gameDurationMs: 60000,
            startedAt: 1,
            completedAt: 60001,
          },
        ],
      }),
    );
  }, KEY);
  await deleteGameDb(page); // legacy data → migrated on the next load (ADR-001)
  await page.reload();
  await expect(page.getByTestId('best-score-value')).toHaveText('尚無紀錄');

  await page.getByTestId('start').click();
  await playFormalRun(page);
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved');

  const data = await stored(page);
  expect(data.version).toBe(2); // migrated on the first save
  expect(data.records.map((r: { sessionId: string }) => r.sessionId)).toContain('legacy-1');
  expect(data.records).toHaveLength(2);
  expect(data.lifetimeStats).toMatchObject({ totalGames: 2, bestScore: 99999 });
  expect(Object.keys(data.rulesetBests).sort()).toEqual(['gbs-0.0', 'gbs-0.1']);
  expect(data.rulesetBests['gbs-0.1'].bestScore).toBe(100);

  await page.getByTestId('home-link').click();
  await expect(page.getByTestId('best-score-value')).toHaveText('100');
  expect(errors).toEqual([]);
});

test('a formal run completed right before the page is hidden is still saved', async ({ page }) => {
  await page.goto('/play');
  await playFormalRun(page, () => simulateHidden(page));
  await expect(page.getByTestId('interrupted')).toHaveCount(0);
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved');
  const data = await stored(page);
  expect(data.records).toHaveLength(1);
  expect(data.lifetimeStats.totalGames).toBe(1);
});

test('an effective stage resize aborts the run — also on the first resize after a retry', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'desktop-chromium', 'desktop viewport sizes');
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/play');
  await readMovingTarget(page); // run in progress; the stage reported its size once on mount
  await page.setViewportSize({ width: 1100, height: 700 }); // still landscape, smaller stage
  await expect(page.getByTestId('interrupted')).toHaveAttribute('data-reason', 'stage-resized');

  await page.getByTestId('retry').click(); // new session, no new ResizeObserver callback
  await expect(page.getByTestId('countdown')).toHaveText('3');
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId('interrupted')).toHaveAttribute('data-reason', 'stage-resized');
  expect(await stored(page)).toBeNull(); // interrupted runs are never recorded
  expect(errors).toEqual([]);
});

test('when saving fails the result is still shown with a clear message', async ({ page }) => {
  // ADR-001: records are IndexedDB documents — the browser refuses writing that document (quota).
  await page.addInitScript((k) => {
    for (const m of ['put', 'add'] as const) {
      const original = IDBObjectStore.prototype[m];
      IDBObjectStore.prototype[m] = function (
        this: IDBObjectStore,
        value: unknown,
        key?: IDBValidKey,
      ) {
        if (key === k) throw new DOMException('full', 'QuotaExceededError');
        return original.call(this, value, key);
      } as never;
    }
  }, KEY);
  await page.goto('/play');
  await playFormalRun(page);
  await expect(page.getByTestId('final-score')).toHaveText('100');
  const save = page.getByTestId('save-status');
  await expect(save).toHaveAttribute('data-status', 'failed');
  await expect(save).toContainText('本機儲存空間已滿');
  await expect(page.getByTestId('retry')).toBeVisible();
});
