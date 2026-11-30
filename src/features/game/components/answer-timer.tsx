'use client';
/** Countdown bar for the answer window. Purely visual: the engine's deadline decides time-outs. */
import { useEffect, useRef } from 'react';
import { useGame, useGameSnapshot } from './game-context';

export function AnswerTimer() {
  const { commands } = useGame();
  const window_ = useGameSnapshot((s) => s.answerWindow);
  const barRef = useRef<HTMLDivElement>(null);
  const numRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!window_) return;
    let raf = 0;
    const total = window_.deadline - window_.openedAt;
    const tick = () => {
      const left = Math.max(0, window_.deadline - commands.now());
      if (barRef.current) barRef.current.style.transform = `scaleX(${left / total})`;
      if (numRef.current) numRef.current.textContent = `${(left / 1000).toFixed(1)}s`;
      if (left > 0) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [window_, commands]);

  if (!window_) return null;
  return (
    <div className="flex items-center gap-3" data-testid="answer-timer">
      <div className="bg-surface-3 h-1.5 flex-1 overflow-hidden rounded-full">
        <div ref={barRef} className="bg-secondary h-full origin-left" />
      </div>
      <span ref={numRef} className="text-text-2 w-12 text-right font-mono text-sm" />
    </div>
  );
}
