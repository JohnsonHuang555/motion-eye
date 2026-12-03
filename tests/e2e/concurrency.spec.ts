/**
 * Phase 2D-1 review (ADR-001) — cross-tab data integrity on the REAL browser IndexedDB. Several pages of
 * ONE browser context share the origin's database, like real tabs. Storage operations go through the
 * harness-only page /dev/storage-harness (404 in production builds); data stays in this test's context.
 *
 * Every test checks the FINAL committed data (record count, unique session ids, lifetime stats, ruleset
 * best, epoch, recovery note) — never only the API's "saved".
 * Runs on Chromium here; tests/smoke/data-integrity.spec.ts runs a representative subset on Chromium,
 * Firefox and WebKit.
 */
import { expect, test } from '@playwright/test';
import { readMovingTarget, waitForAnswering } from './helpers';
import { getDocument } from './local-db';
import { harness, h, snapshot } from './storage-harness-client';

test('C-0 reproduction: read and write in separate transactions loses a run; one transaction does not', async ({
  context,
}) => {
  const [a, b] = [await harness(context), await harness(context)];
  await Promise.all([
    h(a, (api) => api.unsafeSlowSave('unsafe-a', 400)),
    h(b, (api) => api.unsafeSlowSave('unsafe-b', 400)),
  ]);
  expect((await snapshot(a)).lifetimeStats.totalGames).toBe(1); // the pre-ADR pattern loses a run
  await h(a, (api) => api.clear(['classic']));
  await Promise.all([
    h(a, (api) => api.saveClassic('real-a')),
    h(b, (api) => api.saveClassic('real-b')),
  ]);
  const s = await snapshot(a);
  expect(s.sessionIds.sort()).toEqual(['real-a', 'real-b']);
  expect(s.lifetimeStats.totalGames).toBe(2);
});

test('C-1/2 54 concurrent Classic saves from three tabs: every run kept once, stats agree', async ({
  context,
}) => {
  const tabs = [await harness(context), await harness(context), await harness(context)];
  const outcomes = await Promise.all(
    tabs.map((p, n) =>
      h(
        p,
        (api, k) =>
          Promise.all(
            Array.from({ length: 18 }, (_, i) => api.saveClassic(`t${k}-${i}`, undefined, 100 + i)),
          ),
        n,
      ),
    ),
  );
  expect(outcomes.flat().every((o) => o === 'saved')).toBe(true);
  const s = await snapshot(tabs[1]!);
  expect(s.sessionIds).toHaveLength(54);
  expect(new Set(s.sessionIds).size).toBe(54);
  expect(s.lifetimeStats.totalGames).toBe(54);
  expect(s.bests.find((b) => b.rulesetVersion === 'gbs-0.1')?.bestScore).toBe(117);
});

test('C-3 the same session saved from three tabs at once counts once', async ({ context }) => {
  const tabs = [await harness(context), await harness(context), await harness(context)];
  const ticket = await h(tabs[0]!, (api) => api.openTicket('same'));
  const out = await Promise.all(
    tabs.map((p) => h(p, (api, t) => api.saveClassic('same', t as never), ticket)),
  );
  expect(out.filter((o) => o === 'saved')).toHaveLength(1);
  expect(out.filter((o) => o === 'duplicate')).toHaveLength(2);
  const s = await snapshot(tabs[2]!);
  expect(s.sessionIds).toEqual(['same']);
  expect(s.lifetimeStats.totalGames).toBe(1);
});

test('C-4/5 concurrent practice and mixed saves stay isolated', async ({ context }) => {
  const [a, b] = [await harness(context), await harness(context)];
  await Promise.all([
    h(a, (api) => Promise.all(Array.from({ length: 10 }, (_, i) => api.savePractice(`pa-${i}`)))),
    h(b, (api) =>
      Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          i % 2 ? api.savePractice(`pb-${i}`) : api.saveClassic(`cb-${i}`),
        ),
      ),
    ),
  ]);
  const s = await snapshot(a);
  expect(s.practiceCount).toBe(15);
  expect(s.sessionIds.sort()).toEqual(['cb-0', 'cb-2', 'cb-4', 'cb-6', 'cb-8']);
  expect(s.lifetimeStats.totalGames).toBe(5); // practice never counts
});

test('C-6 clear vs pending saves: runs started before the clear never write back', async ({
  context,
}) => {
  const [a, b, c] = [await harness(context), await harness(context), await harness(context)];
  await h(a, (api) => api.saveClassic('before'));
  const tickets = await h(a, (api) =>
    Promise.all(Array.from({ length: 10 }, (_, i) => api.openTicket(`pending-${i}`))),
  );
  expect((await h(b, (api) => api.clear(['classic']))).scopes.classic).toBe('cleared');
  const late = await h(
    a,
    (api, ts) =>
      Promise.all(
        (ts as unknown[]).map((t, i) => api.saveClassicOutcome(`pending-${i}`, t as never)),
      ),
    tickets,
  );
  expect(late.every((o) => o.status === 'failed' && o.error === 'cleared')).toBe(true);
  expect(await h(c, (api) => api.saveClassic('after'))).toBe('saved');
  const s = await snapshot(c);
  expect(s.sessionIds).toEqual(['after']); // nothing resurrected
  expect(s.lifetimeStats.totalGames).toBe(1);
  expect(JSON.parse(s.epoch!).classic).not.toBe('initial');
});

test('C-6b a clear racing 30 saves from three tabs: final data = saves with a post-clear ticket', async ({
  context,
}) => {
  const tabs = [await harness(context), await harness(context), await harness(context)];
  const early = await Promise.all(
    tabs.map((p, n) =>
      h(
        p,
        (api, k) => Promise.all(Array.from({ length: 5 }, (_, i) => api.openTicket(`e${k}-${i}`))),
        n,
      ),
    ),
  );
  const [, ...results] = await Promise.all([
    h(tabs[0]!, (api) => api.clear(['classic'])),
    ...tabs.map((p, n) =>
      h(
        p,
        (api, arg) => {
          const [k, ts] = arg as [number, unknown[]];
          return Promise.all([
            ...ts.map((t, i) => api.saveClassicOutcome(`e${k}-${i}`, t as never)),
            ...Array.from({ length: 5 }, (_, i) => api.saveClassicOutcome(`l${k}-${i}`)),
          ]);
        },
        [n, early[n]],
      ),
    ),
  ]);
  const s = await snapshot(tabs[1]!);
  for (const id of s.sessionIds) expect(id.startsWith('l')).toBe(true); // no early run survives
  for (const o of results.flat())
    expect(
      ['saved', 'failed'].includes(o.status) && (o.status === 'saved' || o.error === 'cleared'),
    ).toBe(true);
  expect(s.lifetimeStats.totalGames).toBe(s.sessionIds.length); // stats match the records exactly
  expect(new Set(s.sessionIds).size).toBe(s.sessionIds.length);
});

test('C-7 recovery vs save: a damaged payload is recovered once, both runs kept', async ({
  context,
}) => {
  const [a, b] = [await harness(context), await harness(context)];
  await h(a, (api) => api.saveClassic('base'));
  await h(a, (api) => api.damageRecoveryNote());
  await Promise.all([h(a, (api) => api.saveClassic('ra')), h(b, (api) => api.saveClassic('rb'))]);
  const s = await snapshot(a);
  expect(s.sessionIds.sort()).toEqual(['base', 'ra', 'rb']);
  expect(s.lifetimeStats.totalGames).toBe(3);
  expect(s.backups).toBe(1); // exactly one verified backup of the damaged payload
  expect(s.health.state).toBe('ok');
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
  await a.waitForTimeout(600); // past the coalescing delay: the cleared setup is not written back
  expect(await a.evaluate(() => localStorage.getItem('motion-eye:practice:config'))).toBeNull();
});

test('N-1 Classic saved in tab A → Profile in tab B updates (notification after commit)', async ({
  context,
}) => {
  const profile = await context.newPage();
  const tab = await harness(context);
  await profile.goto('/profile');
  await expect(profile.getByTestId('profile-empty')).toBeVisible();
  await h(tab, (api) => api.saveClassic('from-other-tab', undefined, 4321));
  await expect(profile.getByTestId('pf-games')).toContainText('1');
  await expect(profile.getByTestId('profile-bests')).toContainText('4,321');
});

test('N-2 practice saved in tab A → practice history in tab B updates', async ({ context }) => {
  const history = await context.newPage();
  const tab = await harness(context);
  await history.goto('/history');
  await history.getByTestId('tab-practice').click();
  await expect(history.getByTestId('practice-history-empty')).toBeVisible();
  await h(tab, (api) => api.savePractice('px-1'));
  await expect(history.getByTestId('practice-history-empty')).toHaveCount(0);
});

test('N-3/4 Clear in tab A → Home and Settings in tab B update (never a superseded snapshot)', async ({
  context,
}) => {
  const tab = await harness(context);
  await h(tab, (api) => api.saveClassic('home-best', undefined, 777));
  const home = await context.newPage();
  const settings = await context.newPage();
  await home.goto('/');
  await settings.goto('/settings');
  await expect(home.getByTestId('best-score-value')).toHaveText('777');
  await expect(settings.getByTestId('settings-data-summary')).toContainText('正式場次 1');
  await h(tab, (api) => api.clear(['classic', 'practice', 'tutorial', 'settings']));
  await expect(home.getByTestId('best-score-value')).toHaveText('尚無紀錄');
  await expect(settings.getByTestId('settings-data-summary')).toContainText('正式場次 0');
  // a later save from yet another tab shows up too (the newest read wins)
  await h(tab, (api) => api.saveClassic('after-clear', undefined, 55));
  await expect(home.getByTestId('best-score-value')).toHaveText('55');
});

test('F-1 a transaction aborted after its write succeeded: failed, nothing persisted', async ({
  context,
}) => {
  const page = await harness(context);
  await h(page, (api) => api.saveClassic('kept'));
  const out = await h(page, (api) => api.saveAborted('aborted'));
  expect(out).toEqual({ status: 'failed', error: 'write-failed' });
  const s = await snapshot(page);
  expect(s.sessionIds).toEqual(['kept']);
  expect(s.lifetimeStats.totalGames).toBe(1);
});

test('F-2 a write queued past its timeout is aborted (timeout); it never lands later', async ({
  context,
}) => {
  const [a, b] = [await harness(context), await harness(context)];
  await h(a, (api) => api.saveClassic('kept'));
  expect(await h(a, (api) => api.prepareTimedSave('too-late', 300))).toBe(true); // run started
  const hold = h(b, (api) => api.holdTransaction(1500));
  await a.waitForTimeout(100);
  expect(await h(a, (api) => api.runTimedSave('too-late'))).toEqual({
    status: 'failed',
    error: 'timeout',
  });
  await hold;
  await a.waitForTimeout(200);
  expect((await snapshot(a)).sessionIds).toEqual(['kept']);
  expect(await h(a, (api) => api.saveClassic('later'))).toBe('saved');
});

test('F-3 IndexedDB unavailable: not saved, nothing written to localStorage either', async ({
  context,
}) => {
  const page = await harness(context);
  const out = await h(page, (api) => api.saveWithoutIndexedDB('nowhere'));
  expect(out).toEqual({ status: 'failed', error: 'unavailable' });
  expect(await page.evaluate(() => localStorage.getItem('motion-eye:records'))).toBeNull();
  expect(await getDocument(page, 'motion-eye:records')).toBeNull();
});

test('C-14 restart while the result is still saving: the run is saved, the new run is clean', async ({
  context,
}) => {
  const game = await context.newPage();
  const other = await harness(context);
  await game.goto('/play');
  for (let i = 0; i < 3; i++) {
    const seen = await readMovingTarget(game);
    await waitForAnswering(game);
    if (i === 2) void h(other, (api) => api.holdTransaction(2500)).catch(() => undefined);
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
  await expect
    .poll(async () => (await snapshot(other)).lifetimeStats.totalGames, { timeout: 8000 })
    .toBe(1);
  await expect(game.getByTestId('result')).toHaveCount(0);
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
            await api.snapshot();
          }
        },
        n,
      ),
    ),
  );
  expect(Date.now() - started).toBeLessThan(20_000);
  const s = await snapshot(pages[0]!);
  expect(s.lifetimeStats.totalGames).toBe(36);
  expect(new Set(s.sessionIds).size).toBe(36);
});

test('M-1 legacy localStorage data in several tabs: imported once, then saves from every tab', async ({
  context,
}) => {
  const seedPage = await context.newPage();
  await seedPage.goto('/dev/storage-harness');
  await seedPage.evaluate(() => {
    const rec = (id: string) => ({
      sessionId: id,
      rulesetVersion: 'gbs-0.1',
      contentType: 'number',
      mode: 'classic',
      seed: 1,
      isDebug: false,
      finalScore: 100,
      correctCount: 1,
      wrongCount: 3,
      timeoutCount: 0,
      totalAnswered: 4,
      accuracy: 0.25,
      highestPassedLevel: 1,
      reachedLevel: 1,
      maxCombo: 1,
      fastestSuccessfulBaseDurationMs: 2400,
      actualTravelDurationMs: 2600,
      gameDurationMs: 20000,
      startedAt: 1,
      completedAt: 20001,
    });
    localStorage.setItem(
      'motion-eye:records',
      JSON.stringify({ version: 1, records: [rec('legacy-1'), rec('legacy-2')] }),
    );
  });
  await seedPage.evaluate(
    () =>
      new Promise((r) => {
        const q = indexedDB.deleteDatabase('motion-eye-local');
        q.onsuccess = q.onerror = () => r(null);
      }),
  );
  const tabs = [await harness(context), await harness(context), await harness(context)];
  const outs = await Promise.all(tabs.map((p, n) => h(p, (api, k) => api.saveClassic(`m${k}`), n)));
  expect(outs).toEqual(['saved', 'saved', 'saved']);
  const s = await snapshot(tabs[0]!);
  expect(s.sessionIds.sort()).toEqual(['legacy-1', 'legacy-2', 'm0', 'm1', 'm2']);
  expect(s.lifetimeStats.totalGames).toBe(5);
  expect(await tabs[0]!.evaluate(() => localStorage.getItem('motion-eye:records'))).toBeNull();
});
