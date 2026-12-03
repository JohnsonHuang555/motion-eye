/**
 * Phase 2D-1 accessibility sweep (axe-core in Chromium, every rule, no exceptions) over the dialogs and
 * states listed in the brief. axe passing is NOT full WCAG conformance and not a screen-reader test
 * (docs/REAL_DEVICE_QA.md RD-20).
 */
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { readMovingTarget } from './helpers';
import { deleteDocuments, deleteGameDb, putDocuments } from './local-db';
import { seedPayload } from './seed-records';

const require = createRequire(import.meta.url);
const AXE = require.resolve('axe-core/axe.min.js');

async function axe(page: Page, scope = 'body') {
  await page.addScriptTag({ path: AXE });
  return page.evaluate(async (sel) => {
    const w = window as unknown as {
      axe: {
        run: (
          c: unknown,
          o: unknown,
        ) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }>;
      };
    };
    const r = await w.axe.run(sel, { resultTypes: ['violations'] });
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  }, scope);
}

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

test('A-1 dialogs, notices and settings states have no axe violations', async ({ page }) => {
  test.setTimeout(180_000);
  const p = seedPayload() as { lifetimeStats: Record<string, number> };
  await seed(
    page,
    {
      'motion-eye:settings': JSON.stringify({
        version: 1,
        highContrast: true,
        reducedMotion: 'reduced',
        qaDiagnostics: true,
      }),
    },
    { ...p, lifetimeStats: { ...p.lifetimeStats, totalPlaytimeMs: 1 } }, // → recovery notice
  );

  // Recovery notice (Profile) — high contrast + reduced motion are on for the whole sweep
  await page.goto('/profile');
  await expect(page.getByTestId('recovery-notice')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
  expect(await axe(page), 'profile + recovery notice').toEqual([]);

  // History detail dialog
  await page.goto('/history');
  await page.getByTestId('history-row').first().click();
  await expect(page.getByTestId('history-detail')).toBeVisible();
  expect(await axe(page), 'history detail').toEqual([]);

  // Settings (form controls incl. QA switch) and the clear confirmation dialog
  await page.goto('/settings');
  expect(await axe(page), 'settings').toEqual([]);
  await page.getByTestId('data-clear-practice').click();
  await expect(page.getByTestId('clear-dialog')).toBeVisible();
  expect(await axe(page), 'clear confirmation').toEqual([]);
  await page.getByTestId('clear-cancel').click();

  // Partial export confirmation (broken practice history)
  await putDocuments(page, { 'motion-eye:practice:history': '{broken' });
  await page.getByTestId('data-export').click();
  await expect(page.getByTestId('export-partial')).toBeVisible();
  expect(await axe(page), 'partial export').toEqual([]);
  await page.getByTestId('export-partial-cancel').click();
  await deleteDocuments(page, ['motion-eye:practice:history']);

  // Practice pause dialog and practice result with the QA export
  await page.goto('/practice');
  await page.getByTestId('preset-beginner').click();
  await page.getByTestId('practice-start').click();
  await readMovingTarget(page);
  await page.getByTestId('practice-pause').click();
  await expect(page.getByTestId('pause-dialog')).toBeVisible();
  expect(await axe(page), 'pause dialog').toEqual([]);
  await page.getByTestId('pause-end').click();
  await expect(page.getByTestId('practice-result')).toBeVisible();
  expect(await axe(page), 'practice result + QA export').toEqual([]);
});

test('A-2 focus returns to the trigger after closing a confirmation dialog', async ({ page }) => {
  await seed(page);
  await page.goto('/settings');
  const trigger = page.getByTestId('data-clear-classic');
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('clear-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('clear-dialog')).toBeHidden();
  await expect(trigger).toBeFocused();
});
