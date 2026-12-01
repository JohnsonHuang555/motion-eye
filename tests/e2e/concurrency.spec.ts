/**
 * Phase 2D-1 — TD-01 cross-tab storage consistency. Several pages of ONE browser context share
 * localStorage (and the Web Locks of the origin), like real tabs. Storage operations are driven through
 * the harness-only page /dev/storage-harness (404 in production builds); everything is written into
 * this test's own browser context.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readMovingTarget, waitForAnswering } from './helpers';

type Harness = {
  locksSupported(): boolean;
  openTicket(): unknown;
  openPracticeTicket(): unknown;
  saveClassic(id: string, ticket?: unknown, score?: number): Promise<string>;
  saveClassicOutcome(id: string, ticket?: unknown): Promise<{ status: string; error?: string }>;
  saveClassicTimeout(id: string, ms: number): Promise<{ status: string; error?: string }>;
  saveClassicNoLocks(id: string): Promise<{ status: string; error?: string }>;
  savePractice(id: string, ticket?: unknown): Promise<{ status: string; error?: string }>;
  clear(scopes: string[]): Promise<{ ok: boolean }>;
  snapshot(): {
    records: { sessionId: string }[];
    lifetimeStats: { totalGames: number };
    health: { state: string };
  };
  practiceCount(): number;
  unsafeSlowSave(id: string, delayMs: number): Promise<string>;
  lockedSlowSave(id: string, delayMs: number): Promise<string>;
  lockOnlySlowSave(id: string, delayMs: number): Promise<string>;
  holdLock(ms: number): Promise<void>;
};

async function harness(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto('/dev/storage-harness');
  await expect(page.getByTestId('storage-harness')).toHaveAttribute('data-ready', 'true');
  return page;
}

const h = <T>(page: Page, fn: (api: Harness, arg: unknown) => T | Promise<T>, arg?: unknown) =>
  page.evaluate(
    ([src, a]) => {
      const api = (window as unknown as { __meStorageHarness: Harness }).__meStorageHarness;
      return new Function('api', 'arg', `return (${src})(api, arg);`)(api, a);
    },
    [fn.toString(), arg] as const,
  ) as Promise<T>;

const games = (page: Page) => h(page, (api) => api.snapshot().lifetimeStats.totalGames);

test('C-0 reproduction: an unlocked read-modify-write in two tabs loses a run; lock + freshness prevents it', async ({
  context,
}) => {
  const [a, b] = [await harness(context), await harness(context)];
  expect(await h(a, (api) => api.locksSupported())).toBe(true);
  await Promise.all([
    h(a, (api) => api.unsafeSlowSave('unsafe-a', 400)),
    h(b, (api) => api.unsafeSlowSave('unsafe-b', 400)),
  ]);
  expect(await games(a)).toBe(1); // TD-01: one of the two runs was overwritten
  await h(a, (api) => api.clear(['classic']));
  await Promise.all([
    h(a, (api) => api.lockedSlowSave('locked-a', 400)),
    h(b, (api) => api.lockedSlowSave('locked-b', 400)),
  ]);
  expect(await games(a)).toBe(2); // same slow write under lock + freshness: nothing lost
});

test('C-0b lock-only (no freshness step) is measured, not trusted', async ({ context }) => {
  // Evidence for write-sequence.ts: back-to-back saves under the bare lock, reading immediately.
  const [a, b] = [await harness(context), await harness(context)];
  await Promise.all([
    h(a, async (api) => {
      for (let i = 0; i < 25; i++) await api.lockOnlySlowSave(`la-${i}`, 0);
    }),
    h(b, async (api) => {
      for (let i = 0; i < 25; i++) await api.lockOnlySlowSave(`lb-${i}`, 0);
    }),
  ]);
  const kept = await games(a);
  test.info().annotations.push({ type: 'lock-only kept', description: `${kept} / 50` });
  console.log(`[C-0b] lock-only kept ${kept} / 50 runs`);
  expect(kept).toBeLessThanOrEqual(50);
});

test('C-1/2 concurrent Classic saves from two tabs: every run kept, career +1 per run', async ({
  context,
}) => {
  const [a, b] = [await harness(context), await harness(context)];
  await Promise.all([
    h(a, async (api) => {
      for (let i = 0; i < 25; i++) await api.saveClassic(`a-${i}`);
    }),
    h(b, async (api) => {
      for (let i = 0; i < 25; i++) await api.saveClassic(`b-${i}`);
    }),
  ]);
  const snap = await h(a, (api) => api.snapshot());
  expect(snap.lifetimeStats.totalGames).toBe(50);
  expect(new Set(snap.records.map((r) => r.sessionId)).size).toBe(50);
  expect(snap.health.state).toBe('ok');
});

test('C-3 the same session saved from two tabs at once counts once', async ({ context }) => {
  const [a, b] = [await harness(context), await harness(context)];
  const out = await Promise.all([
    h(a, (api) => api.saveClassic('same-session')),
    h(b, (api) => api.saveClassic('same-session')),
  ]);
  expect(out.sort()).toEqual(['duplicate', 'saved']);
  expect(await games(a)).toBe(1);
});

test('C-4/5 concurrent practice saves and mixed Classic / practice saves stay isolated', async ({
  context,
}) => {
  const [a, b] = [await harness(context), await harness(context)];
  await Promise.all([
    h(a, async (api) => {
      for (let i = 0; i < 20; i++) await api.savePractice(`pa-${i}`);
    }),
    h(b, async (api) => {
      for (let i = 0; i < 20; i++) {
        await api.savePractice(`pb-${i}`);
        await api.saveClassic(`cb-${i}`);
      }
    }),
  ]);
  expect(await h(a, (api) => api.practiceCount())).toBe(40);
  expect(await games(a)).toBe(20);
  const raw = await a.evaluate(() => localStorage.getItem('motion-eye:records') ?? '');
  expect(raw).not.toContain('"pa-');
});

test('C-6 clear vs pending saves: runs started before the clear never write back', async ({
  context,
}) => {
  const [a, b] = [await harness(context), await harness(context)];
  await h(a, (api) => api.saveClassic('kept-before'));
  // Tab A: 10 runs that STARTED before the clear, saving while tab B clears.
  const tickets = await h(a, (api) => Array.from({ length: 10 }, () => api.openTicket()));
  const [results] = await Promise.all([
    h(
      a,
      async (api, ts) => {
        const out: string[] = [];
        for (let i = 0; i < 10; i++) {
          const o = await api.saveClassicOutcome(`pre-${i}`, (ts as unknown[])[i]);
          out.push(o.error ?? o.status);
        }
        return out;
      },
      tickets,
    ),
    h(b, (api) => api.clear(['classic'])),
  ]);
  expect(await games(a)).toBe(0); // nothing that started before the clear survives it
  expect(results.every((r) => r === 'saved' || r === 'cleared')).toBe(true);
  // A run that starts after the clear saves normally.
  expect(await h(a, (api) => api.saveClassic('after-clear', api.openTicket()))).toBe('saved');
  expect(await games(b)).toBe(1);
  // Practice scope behaves the same and Classic is untouched by a practice clear.
  const pt = await h(a, (api) => api.openPracticeTicket());
  await h(b, (api) => api.clear(['practice']));
  expect(await h(a, (api, t) => api.savePractice('late', t), pt)).toMatchObject({
    status: 'failed',
    error: 'cleared',
  });
  expect(await games(a)).toBe(1);
});

test('C-7 recovery vs save: a damaged payload is recovered once, both runs kept', async ({
  context,
}) => {
  const [a, b] = [await harness(context), await harness(context)];
  await h(a, (api) => api.saveClassic('base'));
  await a.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('motion-eye:records')!);
    localStorage.setItem(
      'motion-eye:records',
      JSON.stringify({ ...p, meta: { ...p.meta, recovery: { issues: 123 } } }),
    );
  });
  await Promise.all([h(a, (api) => api.saveClassic('ra')), h(b, (api) => api.saveClassic('rb'))]);
  expect(await games(a)).toBe(3);
  const backups = await a.evaluate(
    () =>
      Object.keys(localStorage).filter((k) => k.startsWith('motion-eye:records:corrupted:')).length,
  );
  expect(backups).toBe(1);
});

test('C-8 settings: a change and a reset in one tab reach the other tab; no write loop', async ({
  context,
}) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await a.goto('/settings');
  await b.goto('/settings');
  await a.getByTestId('settings-sound').locator('..').click();
  await expect(b.getByTestId('settings-sound')).toBeChecked();
  await a.getByTestId('settings-contrast').locator('..').click();
  await expect(b.locator('html')).toHaveAttribute('data-contrast', 'high');
  await a.getByTestId('settings-reset').click();
  await a.getByTestId('clear-confirm').click();
  await expect(b.getByTestId('settings-sound')).not.toBeChecked();
  await expect(b.locator('html')).not.toHaveAttribute('data-contrast', 'high');
  // No ping-pong: nothing rewrites the settings key once both tabs are idle.
  const before = await a.evaluate(() => localStorage.getItem('motion-eye:settings'));
  await b.waitForTimeout(800);
  expect(await a.evaluate(() => localStorage.getItem('motion-eye:settings'))).toBe(before);
});

test('C-8b a settings change in another tab never disturbs a running Classic game', async ({
  context,
}) => {
  const game = await context.newPage();
  const other = await context.newPage();
  await game.goto('/play');
  await readMovingTarget(game);
  const box = await game.getByTestId('stage').boundingBox();
  await other.goto('/settings');
  await other.getByTestId('settings-contrast').locator('..').click();
  await other.getByTestId('settings-motion').getByText('減少', { exact: true }).click();
  await expect(game.locator('html')).toHaveAttribute('data-contrast', 'high');
  await expect(game.getByTestId('interrupted')).toHaveCount(0);
  expect(await game.getByTestId('stage').boundingBox()).toEqual(box);
  await waitForAnswering(game);
});

test('C-9 practice setup: a clear in another tab resets the open setup page', async ({
  context,
}) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await a.goto('/practice');
  const defaults = await a.getByTestId('practice-summary').textContent();
  await a.getByTestId('preset-expert').click();
  await expect(a.getByTestId('practice-summary')).not.toHaveText(defaults ?? '');
  await b.goto('/settings');
  await b.getByTestId('data-clear-practice').click();
  await b.getByTestId('clear-confirm').click();
  await expect(a.getByTestId('practice-summary')).toHaveText(defaults ?? '');
  expect(await a.evaluate(() => localStorage.getItem('motion-eye:practice:config'))).toBeNull();
});

test('C-10 profile updates when another tab saves', async ({ context }) => {
  const profile = await context.newPage();
  const tab = await harness(context);
  await profile.goto('/profile');
  await expect(profile.getByTestId('profile-empty')).toBeVisible();
  await h(tab, (api) => api.saveClassic('from-other-tab', undefined, 4321));
  await expect(profile.getByTestId('pf-games')).toContainText('1');
  await expect(profile.getByTestId('profile-bests')).toContainText('4,321');
});

test('C-11 export waits for a writer in another tab and reports "busy" past the timeout', async ({
  context,
}) => {
  const page = await context.newPage();
  const writer = await harness(context);
  await h(writer, (api) => api.saveClassic('exported'));
  await page.goto('/settings');
  void h(writer, (api) => api.holdLock(1500)).catch(() => undefined);
  await page.waitForTimeout(100);
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 10_000 }),
    page.getByTestId('data-export').click(),
  ]);
  const json = JSON.parse(
    await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString()),
  );
  expect(json.classic.lifetimeStats.totalGames).toBe(1);
  expect(json.classic.records).toHaveLength(1);
  void h(writer, (api) => api.holdLock(7000)).catch(() => undefined);
  await page.waitForTimeout(100);
  await page.getByTestId('data-export').click();
  await expect(page.getByTestId('export-status')).toHaveAttribute('data-state', 'failed', {
    timeout: 8000,
  });
  await expect(page.getByTestId('export-status')).toContainText('其他分頁正在寫入');
});

test('C-12 without Web Locks the app still saves (documented uncoordinated fallback)', async ({
  context,
}) => {
  await context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'locks', { get: () => undefined });
  });
  const page = await harness(context);
  expect(await h(page, (api) => api.locksSupported())).toBe(false);
  expect(await page.evaluate(() => navigator.locks)).toBeUndefined();
  expect(await h(page, (api) => api.saveClassic('no-locks'))).toBe('saved');
  expect(await games(page)).toBe(1);
});

test('C-13 a lock that is not granted in time fails the save; nothing is written', async ({
  context,
}) => {
  const [a, b] = [await harness(context), await harness(context)];
  void h(b, (api) => api.holdLock(2500)).catch(() => undefined);
  await a.waitForTimeout(100);
  expect(await h(a, (api) => api.saveClassicTimeout('too-late', 400))).toEqual({
    status: 'failed',
    error: 'lock-timeout',
  });
  expect(await games(a)).toBe(0);
  await b.waitForTimeout(2600);
  expect(await h(a, (api) => api.saveClassic('later'))).toBe('saved');
});

test('C-14 restart while the result is still saving: the run is saved, the new run is clean', async ({
  context,
}) => {
  const game = await context.newPage();
  const other = await harness(context);
  await game.goto('/play');
  // lose three lives quickly (wrong choices)
  for (let i = 0; i < 3; i++) {
    const seen = await readMovingTarget(game);
    await waitForAnswering(game);
    if (i === 2) void h(other, (api) => api.holdLock(2500)).catch(() => undefined); // another tab writes at game over
    const wrong = await game
      .locator('[data-option]')
      .evaluateAll(
        (els, s) => els.map((e) => e.getAttribute('data-option')).find((o) => o !== s),
        seen,
      );
    await game.locator(`[data-option="${wrong}"]`).click();
  }
  await expect(game.getByTestId('result')).toBeVisible({ timeout: 10_000 });
  await expect(game.getByTestId('save-status')).toHaveAttribute('data-status', 'pending');
  await game.getByTestId('retry').click(); // restart while saving
  await expect(game.getByTestId('countdown')).toBeVisible();
  await expect.poll(() => games(other), { timeout: 8000 }).toBe(1); // the finished run was saved
  await expect(game.getByTestId('result')).toHaveCount(0); // the old outcome never shows up
});

test('C-15 no deadlock: mixed operations from three tabs all finish', async ({ context }) => {
  const pages = [await harness(context), await harness(context), await harness(context)];
  const started = Date.now();
  await Promise.all(
    pages.map((p, n) =>
      h(
        p,
        async (api, k) => {
          for (let i = 0; i < 12; i++) {
            if (i % 5 === 4) await api.clear(['practice']);
            await api.saveClassic(`dl-${k}-${i}`);
            await api.savePractice(`dlp-${k}-${i}`);
            api.snapshot();
          }
        },
        n,
      ),
    ),
  );
  expect(Date.now() - started).toBeLessThan(20_000);
  expect(await games(pages[0]!)).toBe(36);
});
