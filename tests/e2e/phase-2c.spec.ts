/**
 * Phase 2C — Practice, Profile, History, Settings, local data, How to Play, accessibility.
 * Production build + test harness. Seeded records are written into this test's own browser context
 * only (never a real player's storage). Not real-device / screen-reader evidence.
 */
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, readMovingTarget, waitForAnswering } from './helpers';

const require = createRequire(import.meta.url);
const AXE = require.resolve('axe-core/axe.min.js');

async function axe(page: Page) {
  await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const w = window as unknown as {
      axe: {
        run: (
          c: unknown,
          o: unknown,
        ) => Promise<{
          violations: { id: string; nodes: { target: string[] }[] }[];
        }>;
      };
    };
    const r = await w.axe.run(document, { resultTypes: ['violations'] });
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  });
}

/** A valid Schema V2 payload for this test context (two rulesets). */
function seedPayload(n = 12) {
  const records = Array.from({ length: n }, (_, k) => {
    const i = n - k; // newest first
    const ruleset = i % 4 === 0 ? 'gbs-0.0' : 'gbs-0.1';
    const correct = 2 + (i % 5);
    const wrong = 3;
    return {
      sessionId: `seed-${i}`,
      rulesetVersion: ruleset,
      contentType: 'number',
      mode: 'classic',
      seed: i,
      isDebug: false,
      finalScore: 100 * i,
      correctCount: correct,
      wrongCount: wrong,
      timeoutCount: 1,
      totalAnswered: correct + wrong,
      accuracy: correct / (correct + wrong),
      highestPassedLevel: 1 + (i % 4),
      reachedLevel: 2 + (i % 4),
      maxCombo: 2,
      fastestSuccessfulBaseDurationMs: 1530,
      actualTravelDurationMs: 1800,
      gameDurationMs: 60_000,
      startedAt: Date.UTC(2026, 10, i, 10),
      completedAt: Date.UTC(2026, 10, i, 10, 1),
    };
  });
  const sum = (f: (r: (typeof records)[number]) => number) => records.reduce((a, r) => a + f(r), 0);
  const bests: Record<string, unknown> = {};
  for (const rs of ['gbs-0.1', 'gbs-0.0']) {
    const of = records.filter((r) => r.rulesetVersion === rs);
    const top = of.reduce((a, b) => (b.finalScore > a.finalScore ? b : a));
    bests[rs] = {
      rulesetVersion: rs,
      games: of.length,
      bestScore: top.finalScore,
      bestScoreSessionId: top.sessionId,
      bestScoreAt: top.completedAt,
      highestPassedLevel: Math.max(...of.map((r) => r.highestPassedLevel)),
      maxCombo: 2,
      fastestSuccessfulBaseDurationMs: 1530,
    };
  }
  return {
    version: 2,
    meta: { appVersion: 'e2e', updatedAt: 1 },
    records,
    lifetimeStats: {
      totalGames: n,
      totalCorrect: sum((r) => r.correctCount),
      totalWrong: sum((r) => r.wrongCount),
      totalTimeout: sum((r) => r.timeoutCount),
      totalAnswered: sum((r) => r.totalAnswered),
      totalPlaytimeMs: sum((r) => r.gameDurationMs),
      bestScore: Math.max(...records.map((r) => r.finalScore)),
      highestPassedLevel: Math.max(...records.map((r) => r.highestPassedLevel)),
      maxCombo: 2,
      fastestSuccessfulBaseDurationMs: 1530,
      firstCompletedAt: Math.min(...records.map((r) => r.completedAt)),
      lastCompletedAt: Math.max(...records.map((r) => r.completedAt)),
    },
    rulesetBests: bests,
    recentSessionIds: records.map((r) => r.sessionId),
    quarantine: [],
  };
}

async function seed(page: Page, extra: Record<string, string> = {}) {
  await page.goto('/');
  await page.evaluate(
    ([payload, more]) => {
      localStorage.setItem('motion-eye:records', payload);
      for (const [k, v] of Object.entries(more)) localStorage.setItem(k, v);
    },
    [JSON.stringify(seedPayload()), extra] as const,
  );
}

/** Practice setup via the UI; fast 2-digit choice unless overridden. */
async function setupPractice(
  page: Page,
  opts: { preset?: string; fastest?: boolean; rounds?: string; timer?: string } = {},
) {
  await page.goto('/practice');
  await expect(page.getByTestId('practice-setup')).toBeVisible();
  await page.getByTestId(opts.preset ?? 'preset-beginner').click();
  if (opts.fastest ?? true) {
    await page.getByTestId('practice-speed').focus();
    await page.keyboard.press('Home'); // 480 ms
  }
  if (opts.rounds)
    await page.getByTestId('practice-rounds').getByText(opts.rounds, { exact: true }).click();
  if (opts.timer) await page.getByTestId('practice-timer').getByText(opts.timer).click();
}

async function answerChoice(page: Page, correct = true) {
  const seen = await readMovingTarget(page);
  await waitForAnswering(page);
  const opts = await page
    .locator('[data-option]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-option') ?? ''));
  await page.locator(`[data-option="${correct ? seen : opts.find((o) => o !== seen)}"]`).click();
  await expect(page.getByTestId('feedback')).toBeVisible();
  return seen;
}

test('2C-1/2 home and mode selection open Practice', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('home-practice').click();
  await expect(page).toHaveURL(/\/practice$/);
  await page.goto('/play/select');
  await page.getByTestId('mode-practice').click();
  await expect(page.getByTestId('launch')).toHaveAttribute('href', '/practice');
  await page.getByTestId('launch').click();
  await expect(page.getByTestId('practice-setup')).toBeVisible();
});

test('2C-3/4 custom speed and digits; choice practice keeps the fixed difficulty', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await setupPractice(page, { preset: 'preset-intermediate', fastest: false });
  await page.getByTestId('practice-digits').focus();
  await page.keyboard.press('ArrowRight'); // 3 → 4 digits
  await expect(page.getByTestId('practice-summary')).toContainText('1.13');
  await expect(page.getByTestId('practice-summary')).toContainText('4 位');
  await page.getByTestId('practice-start').click();
  await expect(page.getByTestId('practice-hud')).toBeVisible();
  await expect(page.getByTestId('practice-speed-label')).toContainText('1.13');
  for (let i = 0; i < 2; i++) expect(await answerChoice(page)).toMatch(/^\d{4}$/);
  await expect(page.getByTestId('practice-rounds-done')).toContainText('2 / 20');
  await expect(page.getByTestId('practice-accuracy')).toHaveText('100%');
  await expect(page.getByTestId('lives')).toHaveCount(0); // no Classic HUD
  await expect(page.getByTestId('score')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('2C-5/6 typed practice without a time limit stays open', async ({ page }) => {
  await setupPractice(page, { preset: 'preset-advanced', fastest: true, timer: '不限時' });
  await page.getByTestId('practice-start').click();
  const seen = await readMovingTarget(page);
  expect(await waitForAnswering(page)).toBe('input');
  await expect(page.getByTestId('answer-timer')).toHaveAttribute('data-untimed', '');
  await page.waitForTimeout(9_000); // longer than the 8 s standard window
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'ANSWERING');
  for (const d of seen) await page.keyboard.press(d);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('feedback')).toHaveAttribute('data-outcome', 'correct');
});

test('2C-7 pause voids the question, hides the target; resume asks a new one', async ({ page }) => {
  await setupPractice(page, { fastest: false });
  await page.getByTestId('practice-start').click();
  await answerChoice(page);
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', /READY|PLAYING/, {
    timeout: 5_000,
  });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause-dialog')).toBeVisible();
  await expect(page.getByTestId('pause-reason')).toHaveAttribute('data-reason', 'user');
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'PAUSED');
  expect(await page.getByTestId('target').evaluate((el) => el.textContent)).toBe('');
  await page.waitForTimeout(6_000); // nothing times out while paused
  await expect(page.getByTestId('practice-rounds-done')).toContainText('1 / 20');
  await page.getByTestId('pause-resume').click();
  await expect(page.getByTestId('countdown')).toBeVisible();
  await answerChoice(page);
  await expect(page.getByTestId('practice-rounds-done')).toContainText('2 / 20');
});

test('2C-8 a 10-round practice ends with its result and never touches official records', async ({
  page,
}) => {
  await setupPractice(page, { rounds: '10' });
  await page.getByTestId('practice-start').click();
  for (let i = 0; i < 10; i++) await answerChoice(page, i % 3 !== 0);
  await expect(page.getByTestId('practice-result')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('pr-rounds')).toHaveText('10');
  await expect(page.getByTestId('pr-correct')).toHaveText('6');
  await expect(page.getByTestId('practice-save')).toContainText('已保存');
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys).not.toContain('motion-eye:records');
  // Profile stays empty; the practice tab shows the session.
  await page.goto('/profile');
  await expect(page.getByTestId('profile-empty')).toBeVisible();
  await page.getByTestId('tab-practice').click();
  await expect(page.getByTestId('practice-history-row')).toHaveCount(1);
});

test('2C-9 unlimited practice ends when the player chooses', async ({ page }) => {
  await setupPractice(page, { rounds: '不限' });
  await page.getByTestId('practice-start').click();
  await answerChoice(page);
  await answerChoice(page, false);
  await page.getByTestId('practice-end').click();
  await expect(page.getByTestId('practice-result')).toBeVisible();
  await expect(page.getByTestId('pr-rounds')).toHaveText('2');
  await page.getByTestId('practice-again').click();
  await expect(page.getByTestId('practice-hud')).toBeVisible();
});

test('2C-11 a finished Classic run updates Profile and History', async ({ page }) => {
  await page.goto('/play');
  for (let i = 0; i < 3; i++) {
    await answerChoice(page, false);
  }
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 10_000 });
  await page.goto('/profile');
  await expect(page.getByTestId('pf-games')).toContainText('1');
  await expect(page.getByTestId('pf-current-best')).toContainText('0'); // 0 is a valid best
  await page.getByTestId('tab-history').click();
  await expect(page.getByTestId('history-row')).toHaveCount(1);
});

test('2C-12/13 history sort / ruleset filter / detail and progress charts use real records', async ({
  page,
}) => {
  await seed(page);
  await page.goto('/history');
  await expect(page.getByTestId('history-row')).toHaveCount(12);
  await page.getByTestId('history-sort').getByText('分數最高').click();
  await expect(page.getByTestId('history-row').first()).toHaveAttribute('data-session', 'seed-12');
  await page.getByTestId('history-ruleset').selectOption('gbs-0.0');
  await expect(page.getByTestId('history-row')).toHaveCount(3);
  await page.getByTestId('history-row').first().click();
  await expect(page.getByTestId('history-detail')).toContainText('gbs-0.0');
  await expect(page.getByTestId('history-detail')).toContainText('逐題');
  await page.keyboard.press('Escape');

  await page.goto('/profile');
  await expect(page.getByTestId('pf-games')).toContainText('12');
  await expect(page.getByTestId('pf-other-rulesets')).toContainText('gbs-0.0');
  const chart = page.getByTestId('trend-chart');
  await expect(chart).toHaveAttribute('data-points', '9'); // current ruleset only
  await page.getByTestId('chart-range').getByText('10', { exact: true }).click();
  await expect(chart).toHaveAttribute('data-points', '9');
  await page.getByTestId('chart-ruleset').selectOption('gbs-0.0');
  await expect(chart).toHaveAttribute('data-points', '3');
  await page.getByTestId('chart-metric').getByText('正確率').click();
  await expect(chart).toHaveAttribute('aria-label', /正確率/);
});

test('2C-14/15/16/17 settings persist; language, sound, motion and contrast apply', async ({
  page,
}) => {
  await page.goto('/settings');
  await page.getByTestId('settings-contrast').locator('..').click();
  await page.getByTestId('settings-motion').getByText('減少', { exact: true }).click();
  await page.getByTestId('settings-sound').locator('..').click();
  await page.getByTestId('settings-volume').focus();
  await page.keyboard.press('Home');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await expect(page.getByTestId('settings-sound')).toBeChecked();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('motion-eye:settings')!)),
  ).toMatchObject({
    soundEnabled: true,
    masterVolume: 0,
    highContrast: true,
    reducedMotion: 'reduced',
  });
  // Reduced motion shortens UI animations only.
  const dur = await page.evaluate(() => {
    const el = document.createElement('div');
    el.className = 'animate-view-in';
    document.body.appendChild(el);
    return getComputedStyle(el).animationDuration;
  });
  expect(dur).toBe('0.001s');
  // Language: same locale policy as the navigation switcher; other settings are kept.
  await page.getByTestId('settings-language').getByText('English').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
});

test('2C high contrast never changes the Classic stage or target', async ({ page }) => {
  const look = async () => {
    await page.goto('/play?level=1&seed=4');
    await readMovingTarget(page);
    return page.evaluate(() => {
      const stage = getComputedStyle(document.querySelector('[data-testid="stage"]')!);
      const target = getComputedStyle(document.querySelector('[data-testid="target"]')!);
      return {
        bg: stage.backgroundColor,
        border: stage.borderTopColor,
        color: target.color,
        font: target.fontFamily,
        size: target.fontSize,
      };
    });
  };
  const normal = await look();
  await page.evaluate(() =>
    localStorage.setItem(
      'motion-eye:settings',
      JSON.stringify({
        version: 1,
        soundEnabled: false,
        masterVolume: 0.6,
        hapticEnabled: false,
        reducedMotion: 'system',
        highContrast: true,
      }),
    ),
  );
  const high = await look();
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
  expect(high).toEqual(normal);
});

test('2C-18/19 export JSON; clearing is confirmed, scoped and updates every page', async ({
  page,
}) => {
  await seed(page, {
    'motion-eye:tutorial': JSON.stringify({ version: 1, status: 'completed', at: 1 }),
    'another-app:key': 'keep',
  });
  await page.goto('/settings');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('data-export').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^motion-eye-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const json = JSON.parse(
    await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString()),
  );
  expect(json).toMatchObject({
    exportSchemaVersion: 1,
    verification: 'local-unverified',
    classic: { schemaVersion: 2, lifetimeStats: { totalGames: 12 } },
  });
  expect(JSON.stringify(json)).not.toContain('another-app');

  await page.getByTestId('data-clear-classic').click();
  await expect(page.getByTestId('clear-dialog')).toContainText('練習紀錄、教學進度與設定會保留');
  await page.getByTestId('clear-cancel').click();
  expect(await page.evaluate(() => localStorage.getItem('motion-eye:records'))).not.toBeNull();
  await page.getByTestId('data-clear-classic').click();
  await page.getByTestId('clear-confirm').click();
  await expect(page.getByTestId('settings-data-summary')).toContainText('正式場次 0');
  const keys = await page.evaluate(() => Object.keys(localStorage).sort());
  expect(keys).toEqual(['another-app:key', 'motion-eye:tutorial']);
  await page.goto('/profile');
  await expect(page.getByTestId('profile-empty')).toBeVisible();
  await page.goto('/');
  await expect(page.getByTestId('best-score-value')).toHaveText('尚無紀錄');
});

test('2C held Enter on a focused keypad key types only one digit', async ({ page }) => {
  await page.goto('/play?level=7&seed=3');
  await readMovingTarget(page);
  expect(await waitForAnswering(page)).toBe('input');
  await page.locator('[data-key="5"]').focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter'); // auto-repeat
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(page.getByTestId('input-slots')).toHaveAttribute('aria-label', /5/);
  const typed = await page.getByTestId('input-slots').evaluate((el) => el.textContent ?? '');
  expect(typed.replace(/\D/g, '')).toBe('5');
});

test('2C-24 accessibility: axe finds no violations on the new pages', async ({ page }) => {
  await seed(page);
  for (const path of [
    '/practice',
    '/profile',
    '/history',
    '/history?view=practice',
    '/settings',
    '/how-to-play',
  ]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect(await axe(page), path).toEqual([]);
  }
});

test('2C how to play reads the rules from the game configuration', async ({ page }) => {
  await page.goto('/how-to-play');
  await expect(page.getByTestId('score-formula')).toContainText(
    'round(100 × Level × ComboMultiplier)',
  );
  await expect(page.getByTestId('score-formula')).toContainText('1.50');
  await expect(page.getByTestId('difficulty-table').locator('tbody tr')).toHaveCount(21);
  await expect(page.getByTestId('how-disclaimer')).toContainText('不是醫療級');
});

test('2C-20 @mobile practice with 8 digits on the number pad', async ({ page }) => {
  await setupPractice(page, { preset: 'preset-extreme', fastest: false });
  await page.getByTestId('practice-start').tap();
  const seen = await readMovingTarget(page);
  expect(seen).toMatch(/^\d{8}$/);
  expect(await waitForAnswering(page)).toBe('input');
  for (const d of seen) await page.locator(`[data-key="${d}"]`).tap();
  await page.getByTestId('confirm').tap();
  await expect(page.getByTestId('feedback')).toHaveAttribute('data-outcome', 'correct');
  await page.getByTestId('practice-pause').tap();
  await expect(page.getByTestId('pause-resume')).toBeVisible();
  const b = (await page.getByTestId('pause-resume').boundingBox())!;
  expect(b.height).toBeGreaterThanOrEqual(44);
  expect(b.y + b.height).toBeLessThanOrEqual(page.viewportSize()!.height);
});

test('2C-21/22 @mobile profile, history and settings fit the screen', async ({ page }) => {
  await seed(page);
  for (const path of ['/profile', '/history', '/settings', '/practice', '/how-to-play']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  await page.goto('/settings');
  await page.getByTestId('settings-contrast').locator('..').tap();
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
});
