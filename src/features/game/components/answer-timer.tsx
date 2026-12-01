'use client';
/**
 * Countdown bar for the answer window. Purely visual: the engine's deadline decides time-outs.
 * Updated through refs in rAF (no React re-render per frame). Screen readers get the total time once,
 * not a per-millisecond countdown.
 */
import { useEffect, useRef } from 'react';
import { useI18n } from '@/i18n/i18n-provider';
import { Icon } from '@/ui/icons';
import { useGame, useGameSnapshot } from './game-context';

const LOW_MS = 1500;

export function AnswerTimer() {
  const { commands } = useGame();
  const { t } = useI18n();
  const window_ = useGameSnapshot((s) => s.answerWindow);
  const barRef = useRef<HTMLDivElement>(null);
  const numRef = useRef<HTMLSpanElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!window_ || !Number.isFinite(window_.deadline)) return;
    let raf = 0;
    const total = window_.deadline - window_.openedAt;
    const tick = () => {
      const left = Math.max(0, window_.deadline - commands.now());
      if (barRef.current) barRef.current.style.transform = `scaleX(${left / total})`;
      if (numRef.current) numRef.current.textContent = `${(left / 1000).toFixed(1)}s`;
      rootRef.current?.toggleAttribute('data-low', left < LOW_MS);
      if (left > 0) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [window_, commands]);

  if (!window_) return <div className="flex-1" />;
  if (!Number.isFinite(window_.deadline))
    // Practice with the timer off (Phase 2C): no countdown, no deadline.
    return (
      <div
        className="flex flex-1 items-center justify-end"
        data-testid="answer-timer"
        data-untimed=""
      >
        <span className="text-text-2 inline-flex items-center gap-1.5 text-sm font-semibold">
          <Icon name="infinity" className="size-4" />
          {t('practice.noLimit')}
        </span>
      </div>
    );
  return (
    <div
      ref={rootRef}
      className="group flex flex-1 items-center gap-3"
      data-testid="answer-timer"
      role="timer"
      aria-label={t('answer.timerAria', {
        sec: Math.round((window_.deadline - window_.openedAt) / 1000),
      })}
    >
      <div className="bg-surface-3 h-1.5 flex-1 overflow-hidden rounded-full">
        <div ref={barRef} className="bg-secondary group-data-low:bg-warning h-full origin-left" />
      </div>
      <span
        ref={numRef}
        aria-hidden="true"
        className="text-text-2 group-data-low:text-warning min-w-11 text-right font-mono text-[15px] leading-none font-bold"
      />
    </div>
  );
}
