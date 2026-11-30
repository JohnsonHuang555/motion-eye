'use client';
import { useGameSnapshot } from './game-context';

/** Countdown, fixation, mode-switch notice and answer feedback — drawn over the stage (outside the moving layer). */
export function StageOverlay() {
  const phase = useGameSnapshot((s) => s.phase);
  const countdown = useGameSnapshot((s) => s.countdown);
  const notice = useGameSnapshot((s) => s.modeSwitchNotice);
  const feedback = useGameSnapshot((s) => s.feedback);
  const level = useGameSnapshot((s) => s.question?.level ?? s.stats?.level ?? 1);

  if (phase === 'COUNTDOWN' && countdown !== null) {
    return (
      <div className="absolute inset-0 grid place-items-center" role="status" aria-live="assertive">
        <div className="flex flex-col items-center gap-2">
          <span className="text-text-2 text-sm">Lv.{level} · 目標只出現一次</span>
          <span data-testid="countdown" className="font-mono text-7xl font-extrabold sm:text-9xl">
            {countdown}
          </span>
        </div>
      </div>
    );
  }
  if (phase === 'READY') {
    return (
      <div className="absolute inset-0 grid place-items-center" aria-hidden={!notice}>
        {notice ? (
          <div
            data-testid="mode-switch-notice"
            role="status"
            className="border-border bg-surface/95 mx-4 max-w-sm rounded-xl border p-4 text-center"
          >
            <p className="font-bold">作答方式切換：改為輸入答案</p>
            <p className="text-text-2 mt-1 text-sm">Lv.7 起需輸入完整位數，作答時間 8 秒。</p>
          </div>
        ) : (
          <span data-testid="fixation" className="relative block h-8 w-8">
            <span className="bg-primary absolute top-0 left-1/2 h-8 w-0.5 -translate-x-1/2" />
            <span className="bg-primary absolute top-1/2 left-0 h-0.5 w-8 -translate-y-1/2" />
          </span>
        )}
      </div>
    );
  }
  if (phase === 'FEEDBACK' && feedback) {
    const ok = feedback.outcome === 'correct';
    const late = feedback.outcome === 'timeout';
    return (
      <div className="absolute inset-0 grid place-items-center" role="status" aria-live="assertive">
        <div
          data-testid="feedback"
          data-outcome={feedback.outcome}
          className="flex flex-col items-center gap-2 text-center"
        >
          <div
            className={`flex items-center gap-3 text-3xl font-extrabold sm:text-5xl ${ok ? 'text-success' : late ? 'text-warning' : 'text-danger'}`}
          >
            <span aria-hidden="true">{ok ? '✓' : late ? '⏱' : '✕'}</span>
            <span>{ok ? '正確' : late ? '超時' : '錯誤'}</span>
            {ok && <span className="text-primary font-mono">+{feedback.pointsAwarded}</span>}
          </div>
          {!ok && (
            <p className="text-text-2">
              正確答案{' '}
              <span data-testid="expected" className="text-text ml-2 font-mono text-2xl font-bold">
                {feedback.expected}
              </span>
            </p>
          )}
          {feedback.leveledUp && (
            <p className="bg-secondary/15 text-secondary rounded-lg px-3 py-1 text-sm font-bold">
              LEVEL UP → Lv.{feedback.levelAfter}
            </p>
          )}
          {!ok && !feedback.final && (
            <p className="text-text-2 text-sm">生命 −1（剩 {feedback.livesAfter}）</p>
          )}
        </div>
      </div>
    );
  }
  return null;
}
