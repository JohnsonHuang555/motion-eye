import { expect, type Page } from '@playwright/test';

/**
 * Reads the number while it moves across the stage — exactly what a player sees.
 * No debug API is used: the production DOM only exposes the content during motion.
 */
export async function readMovingTarget(page: Page): Promise<string> {
  const handle = await page.waitForFunction(
    () => {
      const el = document.querySelector<HTMLElement>('[data-testid="target"]');
      return el && el.style.visibility === 'visible' && el.textContent ? el.textContent : null;
    },
    null,
    { timeout: 30_000, polling: 'raf' },
  );
  return (await handle.jsonValue()) as string;
}

export type Mode = 'choice' | 'input';

export async function waitForAnswering(page: Page): Promise<Mode> {
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'ANSWERING', {
    timeout: 30_000,
  });
  return (await page.getByTestId('input-panel').count()) > 0 ? 'input' : 'choice';
}

/** Plays one question. `correct=false` deliberately answers wrong. Returns the outcome shown. */
export async function playOne(
  page: Page,
  correct: boolean,
  opts: { tap?: boolean } = {},
): Promise<string> {
  const seen = await readMovingTarget(page);
  const mode = await waitForAnswering(page);
  if (mode === 'choice') {
    const options = await page
      .locator('[data-option]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-option') ?? ''));
    const pick = correct ? seen : options.find((o) => o !== seen);
    expect(pick).toBeTruthy();
    const btn = page.locator(`[data-option="${pick}"]`);
    if (opts.tap) await btn.tap();
    else await btn.click();
  } else {
    const value = correct ? seen : (seen[0] === '9' ? '0' : '9') + seen.slice(1);
    for (const d of value) {
      const key = page.locator(`[data-key="${d}"]`);
      if (opts.tap) await key.tap();
      else await page.keyboard.press(d);
    }
    if (opts.tap) await page.getByTestId('confirm').tap();
    else await page.keyboard.press('Enter');
  }
  const fb = page.getByTestId('feedback');
  await expect(fb).toBeVisible();
  return (await fb.getAttribute('data-outcome')) ?? '';
}

export async function simulateHidden(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

/**
 * WebKit reports a Next.js RSC prefetch (`?_rsc=…`) that it aborts during a navigation as an
 * unhandled "… due to access control checks." rejection (seen only in the WebKit engines of the
 * cross-browser smoke matrix). It is not an application error; only exactly this message is ignored —
 * every other page error still fails the test. Real Safari is checked in docs/REAL_DEVICE_QA.md.
 */
const WEBKIT_ABORTED_RSC_PREFETCH = /\?_rsc=[\w-]+ due to access control checks\.$/;

export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    if (WEBKIT_ABORTED_RSC_PREFETCH.test(e.message)) return;
    errors.push(`pageerror: ${e.message}`);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  return errors;
}
