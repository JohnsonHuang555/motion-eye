/**
 * Phase 2B review fixes — browser-level regression tests (production build + test harness).
 * P1-01 keyboard policy, P1-02 stage semantics (axe-core in a real browser), P2-01 tutorial cancel,
 * P2-04 notice → fixation. Not real-device / screen-reader evidence.
 */
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, readMovingTarget, waitForAnswering } from './helpers';
import { getDocument } from './local-db';

const require = createRequire(import.meta.url);
const AXE = require.resolve('axe-core/axe.min.js');

async function axe(page: Page, include: string, disabled: string[] = []) {
  await page.addScriptTag({ path: AXE });
  return page.evaluate(
    async ([sel, off]) => {
      const w = window as unknown as {
        axe: {
          run: (
            c: unknown,
            o: unknown,
          ) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }>;
        };
      };
      const rules = Object.fromEntries(off.map((id) => [id, { enabled: false }]));
      const r = await w.axe.run(sel, { resultTypes: ['violations'], rules });
      return r.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
      );
    },
    [include, disabled] as const,
  );
}

/** Lv.6 harness run → two correct answers → the first Lv.7 (input) question's READY. */
async function reachLv7(page: Page) {
  await page.goto('/play?level=6&seed=12');
  for (let i = 0; i < 2; i++) {
    const seen = await readMovingTarget(page);
    await waitForAnswering(page);
    await page.locator(`[data-option="${seen}"]`).click();
    await expect(page.getByTestId('feedback')).toBeVisible();
  }
}

test('P1-01 Enter on a focused control keeps its native action; Enter elsewhere submits once', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await reachLv7(page);
  const seen = await readMovingTarget(page);
  expect(await waitForAnswering(page)).toBe('input');

  // Mouse on the keypad, then the physical keyboard: both feed the same answer.
  await page.locator(`[data-key="${seen[0]}"]`).click();
  for (const d of seen.slice(1)) await page.keyboard.press(d);
  await expect(page.getByTestId('input-slots')).toContainText(seen.split('').join(''));

  // Enter while the Exit button has focus opens the dialog — it does not submit.
  await page.getByTestId('exit').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('exit-dialog')).toBeVisible();
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'ANSWERING');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('exit-dialog')).toHaveCount(0);

  // Focus back on nothing interactive: Enter submits the complete answer exactly once.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('feedback')).toHaveAttribute('data-outcome', 'correct');
  await expect(page.getByTestId('score-full')).toContainText('分數');
  expect(errors).toEqual([]);
});

test('P1-01 Tab moves through the answer controls with visible focus (not intercepted)', async ({
  page,
}) => {
  await reachLv7(page);
  await readMovingTarget(page);
  await waitForAnswering(page);
  await page.getByTestId('exit').focus();
  await page.keyboard.press('Tab');
  const focused = await page.evaluate(() => document.activeElement?.tagName);
  expect(focused).toBe('BUTTON');
  const outline = await page.evaluate(
    () => getComputedStyle(document.activeElement as Element).outlineStyle,
  );
  expect(outline).not.toBe('none');
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'ANSWERING');
});

test('P2-04 Lv.7: 2.5 s notice, then a separate fixation period, then the target moves', async ({
  page,
}) => {
  await reachLv7(page);
  const notice = page.getByTestId('mode-switch-notice');
  await expect(notice).toBeVisible();
  const shownAt = Date.now();
  await expect(page.getByTestId('fixation')).toHaveAttribute('data-visible', 'false');
  await expect(notice).toHaveCount(0, { timeout: 6_000 });
  const noticeMs = Date.now() - shownAt;
  // Fixation stage of its own: notice gone, still READY, fixation mark visible.
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'READY');
  await expect(page.getByTestId('fixation')).toHaveAttribute('data-visible', 'true');
  const fixationAt = Date.now();
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'PLAYING', {
    timeout: 4_000,
  });
  const fixationMs = Date.now() - fixationAt;
  expect(noticeMs).toBeGreaterThan(1_800); // ~2500 ms (observed from the browser, coarse)
  expect(fixationMs).toBeGreaterThan(400); // 800–1500 ms (coarse lower bound)
  expect(await waitForAnswering(page)).toBe('input');
});

test('P1-02 stage is a region; tutorial controls stay reachable; axe finds no violations', async ({
  page,
}) => {
  await page.goto('/tutorial');
  const stage = page.getByRole('region', { name: /遊戲區域|Play area/ });
  await expect(stage.getByRole('button', { name: '開始試玩' })).toBeVisible();
  await expect(page.getByRole('img', { name: /遊戲區域/ })).toHaveCount(0);
  expect(await axe(page, '[data-testid="tutorial"]')).toEqual([]);
  await page.goto('/play?level=1&seed=3');
  await waitForAnswering(page);
  // TD-07 fixed in Phase 2C: the option name now starts with the visible digits, so the
  // label-content-name-mismatch exception is gone — every axe rule runs.
  expect(await axe(page, '[data-testid="game"]')).toEqual([]);
});

test('P2-01 leaving the tutorial mid-flight leaves no errors and no records', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/tutorial');
  await page.getByTestId('tutorial-start').click();
  await page
    .getByTestId('tutorial-start')
    .click({ timeout: 300 })
    .catch(() => undefined); // rapid double start
  await expect(page.getByTestId('tutorial')).toHaveAttribute('data-step', /fixation|moving/);
  await page.getByTestId('tutorial-skip').click();
  await page.waitForURL('**/play');
  await page.waitForTimeout(3_000); // past the old fixation + playback
  expect(errors).toEqual([]);
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys).toContain('motion-eye:tutorial');
  expect(keys.filter((k) => k === 'motion-eye:records')).toEqual([]);
  expect(await getDocument(page, 'motion-eye:records')).toBeNull(); // nor in IndexedDB (ADR-001)
});
