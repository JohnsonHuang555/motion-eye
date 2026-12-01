'use client';
/**
 * Hero "speed track": three lanes show numbers crossing at the REAL speed of Lv.1 / Lv.8 / Lv.15
 * (speed = lane width / base duration — the same definition as the game stage).
 * Decorative only: own random source (never a game session's), no records, aria-hidden.
 * Motion is written straight to `transform` (no React state per frame). Reduced motion → static.
 */
import { useEffect, useRef } from 'react';
import { getDifficulty } from '@/features/game/domain/difficulty';
import { generateNumberContent } from '@/features/game/domain/question-generator';
import { createRandom } from '@/features/game/domain/random';
import { prefersReducedMotion } from '@/features/settings/settings-store';
import { useI18n } from '@/i18n/i18n-provider';
import { randomUint32 } from '@/lib/ids';

export const TRACK_LEVELS = [1, 8, 15] as const;
const GAP_MS = 650;

export function SpeedTrack() {
  const { t, sec } = useI18n();
  const lanesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = lanesRef.current;
    if (!root) return;
    const random = createRandom(randomUint32()); // decorative; independent of game sessions
    // UI decoration: follows the reduced-motion setting (system preference always wins).
    const reduce = {
      get matches() {
        return prefersReducedMotion();
      },
    };
    const lanes = [...root.querySelectorAll<HTMLElement>('[data-lane]')].map((el, i) => {
      const spec = getDifficulty(Number(el.dataset.lane));
      const run = el.querySelector<HTMLElement>('[data-run]')!;
      const num = el.querySelector<HTMLElement>('[data-num]')!;
      num.textContent = generateNumberContent(spec.digits, random);
      return { run, num, spec, t0: performance.now() + i * 280 };
    });
    let raf = 0;
    const tick = (now: number) => {
      for (const l of lanes) {
        const W = l.run.clientWidth;
        const w = l.num.offsetWidth;
        if (reduce.matches) {
          l.num.style.transform = `translate3d(${((W - w) / 2).toFixed(1)}px,0,0)`;
          l.num.style.visibility = 'visible';
          continue;
        }
        const speed = W / l.spec.baseDurationMs; // px per ms — same rule as the stage
        const total = (W + w) / speed;
        const elapsed = now - l.t0;
        if (elapsed < 0 || elapsed > total) {
          l.num.style.visibility = 'hidden';
          if (elapsed > total + GAP_MS) {
            l.t0 = now;
            l.num.textContent = generateNumberContent(l.spec.digits, random);
          }
          continue;
        }
        l.num.style.visibility = 'visible';
        l.num.style.transform = `translate3d(${(-w + elapsed * speed).toFixed(1)}px,0,0)`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="mx-auto mt-9 max-w-(--content)">
      <div ref={lanesRef} className="relative flex flex-col gap-2.5" aria-hidden="true">
        <div className="border-primary/45 pointer-events-none absolute -top-2.5 -bottom-2.5 left-[calc(76px+10px+(100%-86px)/2)] z-[1] w-0 border-l-[1.5px] border-dashed md:left-[calc(108px+14px+(100%-122px)/2)]">
          <span className="border-primary bg-bg absolute -top-3.5 -left-[7px] size-3.5 rounded-full border-2" />
        </div>
        {TRACK_LEVELS.map((lv) => {
          const spec = getDifficulty(lv);
          return (
            <div
              key={lv}
              data-lane={lv}
              className="grid grid-cols-[76px_minmax(0,1fr)] items-center gap-2.5 md:grid-cols-[108px_minmax(0,1fr)] md:gap-3.5"
            >
              <span className="flex flex-col font-mono leading-[1.15]">
                <b className="text-secondary text-[15px]">Lv.{lv}</b>
                <span className="text-text-3 text-[13px]">{sec(spec.baseDurationMs)}</span>
              </span>
              <div
                data-run
                className="bg-stage border-border relative h-[clamp(56px,7vw,84px)] overflow-hidden rounded-md border bg-[repeating-linear-gradient(90deg,transparent_0_calc(10%-1px),rgb(52_70_95/.55)_calc(10%-1px)_10%)] bg-[length:100%_8px] bg-bottom bg-no-repeat"
              >
                <span
                  data-num
                  className="text-text invisible absolute top-1/2 left-0 -mt-[.55em] font-mono text-[clamp(30px,4.4vw,54px)] leading-[1.1] font-bold tracking-[.02em] whitespace-nowrap will-change-transform"
                />
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-text-3 mt-3 text-[13px] sm:text-right">
        {t('home.track.caption', {
          lv1: sec(getDifficulty(1).baseDurationMs),
          lv15: sec(getDifficulty(15).baseDurationMs),
        })}
      </p>
    </div>
  );
}
