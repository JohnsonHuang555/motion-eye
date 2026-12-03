/**
 * Cross-browser data integrity (Phase 2D-1 review, ADR-001) — runs on every project of
 * playwright.cross-browser.config.ts: Chromium, Firefox, WebKit and two mobile EMULATIONS (automated
 * browser engines, not real devices). Several pages of one context = several tabs on the real
 * IndexedDB of that engine. Every test checks the final committed data.
 */
import { expect, test } from '@playwright/test';
import { h, harness, snapshot } from '../e2e/storage-harness-client';

test('D-1 three tabs, 51 concurrent saves: every run once, stats agree', async ({ context }) => {
  const tabs = [await harness(context), await harness(context), await harness(context)];
  const out = await Promise.all(
    tabs.map((p, n) =>
      h(
        p,
        (api, k) =>
          Promise.all(Array.from({ length: 17 }, (_, i) => api.saveClassic(`x${k}-${i}`))),
        n,
      ),
    ),
  );
  expect(out.flat().filter((o) => o === 'saved')).toHaveLength(51);
  const s = await snapshot(tabs[0]!);
  expect(new Set(s.sessionIds).size).toBe(51);
  expect(s.lifetimeStats.totalGames).toBe(51);
});

test('D-2 clear vs runs started before it: refused, never resurrected; later runs save', async ({
  context,
}) => {
  const [a, b] = [await harness(context), await harness(context)];
  await h(a, (api) => api.saveClassic('before'));
  const tickets = await h(a, (api) =>
    Promise.all([api.openTicket('p-0'), api.openTicket('p-1'), api.openTicket('p-2')]),
  );
  await h(b, (api) => api.clear(['classic']));
  const late = await h(
    a,
    (api, ts) => Promise.all((ts as never[]).map((t, i) => api.saveClassicOutcome(`p-${i}`, t))),
    tickets,
  );
  expect(late.map((o) => o.error)).toEqual(['cleared', 'cleared', 'cleared']);
  expect(await h(b, (api) => api.saveClassic('after'))).toBe('saved');
  const s = await snapshot(b);
  expect(s.sessionIds).toEqual(['after']);
  expect(s.lifetimeStats.totalGames).toBe(1);
});

test('D-3 a transaction aborted after a successful write request persists nothing', async ({
  context,
}) => {
  const page = await harness(context);
  await h(page, (api) => api.saveClassic('kept'));
  expect(await h(page, (api) => api.saveAborted('aborted'))).toEqual({
    status: 'failed',
    error: 'write-failed',
  });
  const s = await snapshot(page);
  expect(s.sessionIds).toEqual(['kept']);
  expect(s.lifetimeStats.totalGames).toBe(1);
});

test('D-4 legacy localStorage data opened by three tabs: imported once, no double counting', async ({
  context,
}) => {
  const first = await context.newPage();
  await first.goto('/dev/storage-harness');
  await first.evaluate(async () => {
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
      JSON.stringify({ version: 1, records: [rec('legacy-a'), rec('legacy-b')] }),
    );
    await new Promise((r) => {
      const q = indexedDB.deleteDatabase('motion-eye-local');
      q.onsuccess = q.onerror = () => r(null);
    });
  });
  const tabs = [await harness(context), await harness(context), await harness(context)];
  const snaps = await Promise.all(tabs.map((p) => snapshot(p)));
  for (const s of snaps) expect(s.lifetimeStats.totalGames).toBe(2);
  expect(await h(tabs[1]!, (api) => api.saveClassic('new'))).toBe('saved');
  const s = await snapshot(tabs[2]!);
  expect(s.sessionIds.sort()).toEqual(['legacy-a', 'legacy-b', 'new']);
  expect(s.lifetimeStats.totalGames).toBe(3);
});

test('D-5 a save in tab A reaches the Profile open in tab B', async ({ context }) => {
  const profile = await context.newPage();
  const tab = await harness(context);
  await profile.goto('/profile');
  await expect(profile.getByTestId('profile-empty')).toBeVisible();
  await h(tab, (api) => api.saveClassic('cross-tab', undefined, 2468));
  await expect(profile.getByTestId('profile-bests')).toContainText('2,468');
});
