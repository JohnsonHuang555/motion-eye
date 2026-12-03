/**
 * Phase 2D-1 — motion calibration in a real browser (Chromium; production build + harness levels).
 * The target's on-screen pass is measured from outside (an observer records when it becomes visible /
 * hidden and its logical width): no production API. Checks the speed definition:
 *   velocity = 1000 / base · travel = (1000 + targetWidth) / velocity = base × (1 + width / 1000)
 * Base duration is NOT the full off-screen → off-screen time. Automated measurement on this machine
 * only — not real-device or high-refresh-rate evidence.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { getDifficulty, STAGE_WIDTH } from '../../src/features/game/domain/difficulty';
import { waitForAnswering } from './helpers';

const LEVELS = [1, 4, 6, 7, 8, 10, 11, 14, 15, 18, 21];

test('motion calibration: digits 2–8 and Lv.1/6/7/10/15/21 match the speed definition', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => {
    const log: { visibleAt: number; hiddenAt: number | null; width: number; digits: number }[] = [];
    (window as unknown as { __pass: typeof log }).__pass = log;
    new MutationObserver(() => {
      const el = document.querySelector<HTMLElement>('[data-testid="target"]');
      if (!el) return;
      const last = log[log.length - 1];
      if (el.style.visibility === 'visible' && (!last || last.hiddenAt !== null))
        log.push({
          visibleAt: performance.now(),
          hiddenAt: null,
          width: el.offsetWidth,
          digits: (el.textContent ?? '').length,
        });
      else if (el.style.visibility === 'hidden' && last && last.hiddenAt === null)
        last.hiddenAt = performance.now();
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['style'] });
  });
  const rows: {
    level: number;
    digits: number;
    baseDurationMs: number;
    velocityUnitsPerS: number;
    targetWidth: number;
    plannedMs: number;
    measuredMs: number;
    errorMs: number;
  }[] = [];
  for (const level of LEVELS) {
    await page.goto(`/play?level=${level}&seed=${level}`);
    await waitForAnswering(page);
    const pass = await page.evaluate(
      () =>
        (
          window as unknown as {
            __pass: { visibleAt: number; hiddenAt: number; width: number; digits: number }[];
          }
        ).__pass[0]!,
    );
    const d = getDifficulty(level);
    const plannedMs = d.baseDurationMs * (1 + pass.width / STAGE_WIDTH);
    const measuredMs = pass.hiddenAt - pass.visibleAt;
    rows.push({
      level,
      digits: pass.digits,
      baseDurationMs: d.baseDurationMs,
      velocityUnitsPerS: (STAGE_WIDTH / d.baseDurationMs) * 1000,
      targetWidth: pass.width,
      plannedMs: Math.round(plannedMs),
      measuredMs: Math.round(measuredMs),
      errorMs: Math.round(measuredMs - plannedMs),
    });
    expect(pass.digits).toBe(d.digits);
    // first visible frame → last frame: never shorter than planned by more than a frame, small lag allowed
    expect(measuredMs).toBeGreaterThan(plannedMs - 20);
    expect(measuredMs).toBeLessThan(plannedMs + 120);
  }
  // Same base ⇒ same speed; longer numbers take longer to leave at the same speed.
  const by = (lv: number) => rows.find((r) => r.level === lv)!;
  expect(by(6).velocityUnitsPerS).toBe(by(7).velocityUnitsPerS); // Lv.6 / Lv.7: 1130 ms both
  expect(by(11).plannedMs).toBeGreaterThan(by(10).plannedMs); // 720 ms: 4 → 5 digits
  expect(by(21).plannedMs).toBeGreaterThan(by(15).plannedMs); // 480 ms: 6 → 8 digits
  for (const r of rows) expect(r.plannedMs).toBeGreaterThan(r.baseDurationMs); // base ≠ full pass
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/motion-calibration.json', JSON.stringify(rows, null, 2));
  console.log(`[motion-calibration] ${JSON.stringify(rows)}`);
});
