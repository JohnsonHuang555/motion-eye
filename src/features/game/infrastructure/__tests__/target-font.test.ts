import { describe, expect, it } from 'vitest';
import { createDomRenderer } from '../renderer/dom-renderer';
import { FONT_TIMEOUT_MS } from '../renderer/target-font';
import type { FontLoader } from '../renderer/target-font';
import { planMotion } from '../../domain/motion';
import { STAGE_WIDTH } from '../../domain/difficulty';
import { ManualClock } from '../../testing/manual-clock';

const PRIMARY = '"Primary Mono"';
const FALLBACK = 'monospace';

/** A controllable font loader: `resolve(true|false)`, `reject()`, or never settle. */
function fakeLoader(initiallyLoaded = false) {
  let loaded = initiallyLoaded;
  let calls = 0;
  const pending: { resolve: (ok: boolean) => void; reject: (e: unknown) => void }[] = [];
  const loader: FontLoader = {
    isLoaded: () => loaded,
    load: () => {
      calls++;
      return new Promise<boolean>((resolve, reject) => pending.push({ resolve, reject }));
    },
  };
  return {
    loader,
    get calls() {
      return calls;
    },
    finish(ok: boolean) {
      loaded = ok;
      for (const p of pending.splice(0)) p.resolve(ok);
    },
    fail() {
      for (const p of pending.splice(0)) p.reject(new Error('network'));
    },
  };
}

/** Width depends on the applied font, so a wrong/late font would show up in the plan. */
const measureByFont = (el: HTMLElement) => ({
  width:
    (el.textContent ?? '').length * (el.style.fontFamily.includes('Primary Mono') ? 70 : 60) + 8,
  height: 124,
});

function setup(initiallyLoaded = false) {
  const clock = new ManualClock();
  const target = document.createElement('div');
  const font = fakeLoader(initiallyLoaded);
  const renderer = createDomRenderer({
    target,
    frames: clock,
    measure: measureByFont,
    font: {
      loader: font.loader,
      schedule: (ms, cb) => clock.schedule(ms, cb),
      primaryFamily: PRIMARY,
      fallbackFamily: FALLBACK,
    },
  });
  const flush = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  return { clock, target, font, renderer, flush };
}

const spec = { kind: 'horizontal', direction: 'ltr', baseDurationMs: 1000, yRatio: 0.5 } as const;

describe('Target font policy (P2-02)', () => {
  it('font already loaded → primary immediately, no timer left behind', async () => {
    const { clock, target, renderer } = setup(true);
    renderer.beginSession();
    expect(clock.pendingTimers).toBe(0);
    expect(await renderer.prepare('1234')).toEqual({ width: 4 * 70 + 8, height: 124 });
    expect(target.style.fontFamily).toContain('Primary Mono');
  });

  it('normal load during the countdown → primary; measured after the font is applied', async () => {
    const { clock, target, font, renderer, flush } = setup();
    renderer.beginSession();
    clock.advance(300);
    font.finish(true);
    await flush();
    expect(clock.pendingTimers).toBe(0); // timeout cleared
    expect((await renderer.prepare('12345678')).width).toBe(8 * 70 + 8);
    expect(target.style.fontFamily).toContain('Primary Mono');
  });

  it.each([
    ['load reports failure', (f: ReturnType<typeof fakeLoader>) => f.finish(false)],
    ['load rejects', (f: ReturnType<typeof fakeLoader>) => f.fail()],
  ])('%s → explicit fallback font', async (_, act) => {
    const { clock, target, font, renderer, flush } = setup();
    renderer.beginSession();
    act(font);
    await flush();
    expect(clock.pendingTimers).toBe(0);
    expect((await renderer.prepare('12')).width).toBe(2 * 60 + 8);
    expect(target.style.fontFamily).toBe(FALLBACK);
  });

  it('timeout → fallback; a late load never swaps the font mid-flight or within the session', async () => {
    const { clock, target, font, renderer, flush } = setup();
    renderer.beginSession();
    const prepared = renderer.prepare('1234');
    clock.advance(FONT_TIMEOUT_MS - 1);
    await flush();
    let resolved = false;
    void prepared.then(() => (resolved = true));
    await flush();
    expect(resolved).toBe(false); // bounded wait, not over yet
    clock.advance(1);
    const size = await prepared;
    expect(size.width).toBe(4 * 60 + 8);
    expect(clock.pendingTimers).toBe(0);

    const plan = planMotion(spec, size);
    const pb = renderer.play(plan);
    clock.frame(16);
    font.finish(true); // the primary font arrives late, mid-flight
    await flush();
    const families = new Set<string>();
    while (clock.pendingFrames) {
      clock.frame(16);
      families.add(target.style.fontFamily);
    }
    const outcome = await pb.done;
    expect(families).toEqual(new Set([FALLBACK]));
    expect(outcome).toMatchObject({ status: 'completed', diagnostics: { font: 'fallback' } });
    // completed only after the fallback-measured width fully left the stage
    if (outcome.status === 'completed')
      expect(outcome.actualTravelMs).toBeGreaterThanOrEqual(
        ((STAGE_WIDTH + size.width) / STAGE_WIDTH) * 1000 - 16,
      );

    // next question of the same session keeps the fallback (consistent conditions)
    expect((await renderer.prepare('5678')).width).toBe(4 * 60 + 8);
    // a new session uses the now-loaded primary font
    renderer.beginSession();
    expect((await renderer.prepare('5678')).width).toBe(4 * 70 + 8);
  });

  it('dispose while waiting for the font: prepare rejects, timer released, late result ignored', async () => {
    const { clock, font, renderer, flush } = setup();
    renderer.beginSession();
    const prepared = renderer.prepare('12');
    renderer.dispose();
    expect(clock.pendingTimers).toBe(0);
    font.finish(true);
    await expect(prepared).rejects.toThrow();
    await flush();
  });

  it('restart while waiting for the font: the stale decision is ignored', async () => {
    const { clock, target, font, renderer, flush } = setup();
    renderer.beginSession();
    const stale = renderer.prepare('12');
    stale.catch(() => undefined);
    renderer.beginSession(); // retry: new session, new decision
    expect(clock.pendingTimers).toBe(1); // only the new session's timeout
    const fresh = renderer.prepare('1234');
    font.finish(true);
    await flush();
    await expect(stale).rejects.toThrow('stale font decision');
    expect((await fresh).width).toBe(4 * 70 + 8);
    expect(target.style.fontFamily).toContain('Primary Mono');
    expect(font.calls).toBe(2);
  });

  it('measures each length with the chosen font', async () => {
    const { font, renderer, flush } = setup();
    renderer.beginSession();
    font.finish(true);
    await flush();
    for (let n = 2; n <= 8; n++)
      expect((await renderer.prepare('9'.repeat(n))).width).toBe(n * 70 + 8);
  });
});

describe('Review P1-03 — a stale prepare never touches the current attempt', () => {
  it('prepare pending → clear (pause) → the late font result rejects and leaves the DOM empty', async () => {
    const { target, font, renderer, flush } = setup();
    renderer.beginSession();
    const stale = renderer.prepare('1234');
    const outcome = stale.then(
      () => 'resolved',
      (e: Error) => e.message,
    );
    renderer.clear(); // practice pause voids the round
    font.finish(true);
    await flush();
    expect(await outcome).toBe('stale prepare');
    expect(target.textContent).toBe('');
    expect(target.style.visibility).toBe('hidden');
  });

  it('an older prepare finishing after a newer one never rewrites or re-measures the new text', async () => {
    const { target, font, renderer, flush } = setup();
    renderer.beginSession();
    const a = renderer.prepare('111').then(
      () => 'a-resolved',
      (e: Error) => e.message,
    );
    renderer.clear();
    const b = renderer.prepare('22222');
    font.finish(true);
    await flush();
    expect(await a).toBe('stale prepare');
    expect(await b).toEqual({ width: 5 * 70 + 8, height: 124 }); // primary font, new text
    expect(target.textContent).toBe('22222');
  });
});
