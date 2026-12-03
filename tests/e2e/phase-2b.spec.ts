/**
 * Phase 2B UI/UX regressions: navigation, unavailable modes, tutorial isolation, personal best,
 * localisation, reduced motion, phase changes vs. stage size, responsive layouts.
 * Answers are read from the moving target like a player — no answer API exists.
 */
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, playOne, readMovingTarget, waitForAnswering } from './helpers';
import { deleteGameDb, readStored, resetLocalData } from './local-db';

const RECORDS = 'motion-eye:records';
const TUTORIAL = 'motion-eye:tutorial';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await resetLocalData(page);
  await page.context().clearCookies();
});

/** Game records live in IndexedDB (ADR-001); the tutorial progress stays in localStorage. */
const stored = (page: Page, key: string) =>
  key === RECORDS
    ? readStored(page, key)
    : page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

/** A valid record of the current ruleset (legacy data, migrated on the next page load). */
const seedBest = async (page: Page, score: number) => {
  await page.evaluate(
    ([k, s]) =>
      localStorage.setItem(
        k as string,
        JSON.stringify({
          version: 1,
          records: [
            {
              sessionId: 'seeded-best',
              rulesetVersion: 'gbs-0.1',
              contentType: 'number',
              mode: 'classic',
              seed: 1,
              isDebug: false,
              finalScore: s,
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
            },
          ],
        }),
      ),
    [RECORDS, score] as const,
  );
  await deleteGameDb(page);
};

test('2–3 mode selection enters Classic; unavailable modes cannot start a game', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto('/play/select');
  // Practice became available in Phase 2C; Time Attack is still an unavailable mode.
  await page.getByTestId('mode-time').click();
  await expect(page.getByTestId('launch')).toBeDisabled();
  await page.getByTestId('mode-classic').click();
  await page.getByTestId('content-word').click();
  await expect(page.getByTestId('launch')).toBeDisabled();
  await page.getByTestId('launch').click({ force: true });
  await expect(page).toHaveURL(/\/play\/select$/);
  await page.getByTestId('content-number').click();
  await page.getByTestId('launch').click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByTestId('countdown')).toHaveText('3');
  expect(errors).toEqual([]);
});

test('4 & 6 tutorial can be completed and is never recorded', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.getByTestId('cta-tutorial').click();
  await expect(page).toHaveURL(/\/tutorial$/);
  await page.getByTestId('tutorial-start').click();
  const seen = await readMovingTarget(page);
  await expect(page.getByTestId('tutorial')).toHaveAttribute('data-step', 'answer', {
    timeout: 15_000,
  });
  await page.locator(`[data-option="${seen}"]`).click();
  await expect(page.getByTestId('tutorial-feedback')).toHaveAttribute('data-correct', 'true');
  await page.getByTestId('tutorial-next').click(); // lives
  await page.getByTestId('tutorial-next').click(); // typed answers
  await page.getByTestId('tutorial-next').click(); // finish
  await expect(page.getByTestId('tutorial-card-finish')).toBeVisible();
  expect(await stored(page, RECORDS)).toBeNull();
  await page.getByTestId('tutorial-finish').click();
  await expect(page).toHaveURL(/\/play$/);
  expect(await stored(page, TUTORIAL)).toMatchObject({ version: 1, status: 'completed' });
  expect(await stored(page, RECORDS)).toBeNull(); // no record, no lifetime stats, no best
  expect(errors).toEqual([]);
});

test('5 tutorial can be skipped (and replayed later)', async ({ page }) => {
  await page.goto('/tutorial');
  await page.getByTestId('tutorial-skip').click();
  await expect(page).toHaveURL(/\/play$/);
  expect(await stored(page, TUTORIAL)).toMatchObject({ status: 'skipped' });
  await page.goto('/tutorial');
  await expect(page.getByTestId('tutorial-card-intro')).toBeVisible(); // replay always possible
});

test('11 & 14 new personal best during the run and on the result; back to home', async ({
  page,
}) => {
  await seedBest(page, 50);
  await page.goto('/');
  await expect(page.getByTestId('best-score-value')).toHaveText('50');
  await page.getByTestId('start').click();
  expect(await playOne(page, true)).toBe('correct'); // 100 > 50
  await expect(page.getByTestId('chip-pb')).toBeVisible();
  expect(await playOne(page, false)).toBe('wrong');
  await expect(page.getByTestId('chip-pb')).toHaveCount(0); // shown once per run
  expect(await playOne(page, false)).toBe('wrong');
  expect(await playOne(page, false)).toBe('wrong');
  await expect(page.getByTestId('result')).toBeVisible();
  await expect(page.getByTestId('new-best')).toHaveAttribute('data-saved', 'true');
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved');
  await page.getByTestId('home-link').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('best-score-value')).toHaveText('100');
});

test('16–17 Chinese by default, English after switching; the choice persists', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant-TW');
  await expect(page.getByTestId('start')).toHaveText('立即挑戰');
  await page.getByTestId('language-switcher').first().click();
  await expect(page.getByTestId('start')).toHaveText('Play now');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.reload();
  await expect(page.getByTestId('start')).toHaveText('Play now');
  await page.getByTestId('start').click();
  await expect(page.getByText('One pass only')).toBeVisible();
  expect(await playOne(page, false)).toBe('wrong');
  await expect(page.getByTestId('feedback')).toContainText('Wrong');
  await expect(page.getByTestId('chip-life')).toHaveText(/Life −1/);
});

test('20 reduced motion: decorative motion stops, the game target still moves at full speed', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const lane = page.locator('[data-num]').first();
  await expect(lane).toBeVisible();
  const t1 = await lane.evaluate((el) => (el as HTMLElement).style.transform);
  await page.waitForTimeout(400);
  expect(await lane.evaluate((el) => (el as HTMLElement).style.transform)).toBe(t1);
  // Game target motion is a rule — unaffected.
  await page.goto('/play?level=1&seed=4');
  await readMovingTarget(page);
  const xs = await page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const el = document.querySelector<HTMLElement>('[data-testid="target"]')!;
        const out: number[] = [];
        const tick = () => {
          const m = /translate3d\(([-\d.]+)px/.exec(el.style.transform);
          if (m) out.push(Number(m[1]));
          if (out.length < 10) requestAnimationFrame(tick);
          else resolve(out);
        };
        requestAnimationFrame(tick);
      }),
  );
  expect(new Set(xs).size).toBeGreaterThan(3);
});

test('21–22 phase changes never resize the stage; a real resize still interrupts', async ({
  page,
}) => {
  // Phase 2D-1 flake fix: instead of sampling the phase at arbitrary moments (a sample taken before
  // the session started read "NONE"; one taken late could miss a short phase), every phase
  // TRANSITION is recorded inside the page together with the stage box at that moment.
  await page.addInitScript(() => {
    const log: { phase: string; box: string }[] = [];
    (window as unknown as { __phaseLog: typeof log }).__phaseLog = log;
    new MutationObserver(() => {
      const game = document.querySelector('[data-testid="game"]');
      const stage = document.querySelector('[data-testid="stage"]');
      const phase = game?.getAttribute('data-phase');
      if (!phase || !stage || phase === log[log.length - 1]?.phase) return;
      const r = stage.getBoundingClientRect();
      log.push({ phase, box: [r.x, r.y, r.width, r.height].join(',') });
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-phase'],
    });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/play?level=6&seed=12');
  for (let i = 0; i < 3; i++) {
    const seen = await readMovingTarget(page);
    const mode = await waitForAnswering(page);
    if (mode === 'choice') await page.locator(`[data-option="${seen}"]`).click();
    else {
      for (const d of seen) await page.keyboard.press(d);
      await page.keyboard.press('Enter');
    }
    await expect(page.getByTestId('feedback')).toBeVisible();
  }
  // wait for an observable state (the next round's READY), not for time
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', /READY|PLAYING|ANSWERING/);
  const log = await page.evaluate(
    () => (window as unknown as { __phaseLog: { phase: string; box: string }[] }).__phaseLog,
  );
  const inRun = log.filter((e) => e.phase !== 'NONE');
  for (const p of ['COUNTDOWN', 'READY', 'PLAYING', 'ANSWERING', 'FEEDBACK'])
    expect(inRun.map((e) => e.phase)).toContain(p);
  expect(new Set(inRun.map((e) => e.box)).size).toBe(1); // identical box in EVERY phase
  await expect(page.getByTestId('interrupted')).toHaveCount(0);
  // The resize policy itself is unchanged.
  await page.setViewportSize({ width: 1100, height: 700 });
  await expect(page.getByTestId('interrupted')).toHaveAttribute('data-reason', 'stage-resized');
});

test('exit dialog never pauses the run: the answer deadline keeps running', async ({ page }) => {
  await page.goto('/play?level=1&seed=8');
  await readMovingTarget(page);
  await waitForAnswering(page);
  await page.getByTestId('exit').click();
  await expect(page.getByTestId('exit-dialog')).toBeVisible();
  await page.keyboard.press('1'); // answer shortcuts are disabled while the dialog is open
  await page.waitForTimeout(5_200); // the 5 s window ends behind the dialog
  await page.getByTestId('exit-stay').click();
  await expect(page.getByTestId('lives')).toHaveAttribute('data-lives', '2'); // timed out meanwhile
});

test('18 @mobile portrait: full choice round on a phone, everything reachable', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.getByTestId('start').tap();
  const seen = await readMovingTarget(page);
  await waitForAnswering(page);
  const vp = page.viewportSize()!;
  const stage = (await page.getByTestId('stage').boundingBox())!;
  for (const opt of await page.locator('[data-option]').all()) {
    const b = (await opt.boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.y).toBeGreaterThanOrEqual(stage.y + stage.height); // never over the stage
    expect(b.y + b.height).toBeLessThanOrEqual(vp.height);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    vp.width,
  );
  await page.locator(`[data-option="${seen}"]`).tap();
  await expect(page.getByTestId('feedback')).toHaveAttribute('data-outcome', 'correct');
  expect(errors).toEqual([]);
});

for (const vp of [
  { width: 844, height: 390 },
  { width: 640, height: 360 },
])
  test(`19 @mobile landscape ${vp.width}×${vp.height}: stage left, answers right, all controls visible`, async ({
    page,
  }) => {
    await page.setViewportSize(vp);
    await page.goto('/play?level=21&seed=11');
    const seen = await readMovingTarget(page);
    expect(await waitForAnswering(page)).toBe('input');
    const stage = (await page.getByTestId('stage').boundingBox())!;
    const area = (await page.getByTestId('answer-area').boundingBox())!;
    expect(stage.x + stage.width).toBeLessThanOrEqual(area.x);
    for (const loc of [
      page.getByTestId('confirm'),
      page.locator('[data-key="0"]'),
      page.locator('[data-key="backspace"]'),
    ]) {
      const b = (await loc.boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.y + b.height).toBeLessThanOrEqual(vp.height);
      expect(b.x + b.width).toBeLessThanOrEqual(vp.width);
    }
    for (const d of seen) await page.locator(`[data-key="${d}"]`).tap();
    await expect(page.getByTestId('input-slots')).toHaveText(seen);
    await page.getByTestId('confirm').tap();
    await expect(page.getByTestId('feedback')).toHaveAttribute('data-outcome', 'correct');
  });
