'use client';
import { useGame, useGameSnapshot } from './game-context';
import { AnswerTimer } from './answer-timer';
import { NumberPad } from './number-pad';

/** Answer controls live below the stage and never overlap it. */
export function AnswerPanel() {
  const { commands } = useGame();
  const phase = useGameSnapshot((s) => s.phase);
  const question = useGameSnapshot((s) => s.question);
  const input = useGameSnapshot((s) => s.input);
  const canSubmit = useGameSnapshot((s) => s.canSubmitInput);
  const feedback = useGameSnapshot((s) => s.feedback);
  const answering = phase === 'ANSWERING';
  const showControls = question !== null && (answering || phase === 'FEEDBACK');

  if (!showControls || !question) {
    return (
      <div
        className="border-border text-text-3 grid h-full place-items-center rounded-2xl border border-dashed p-4 text-center text-sm"
        data-testid="answer-idle"
      >
        {phase === 'PLAYING'
          ? '注視中央 · 目標完全離開畫面後才可作答'
          : phase === 'READY'
            ? '準備 · 目標只會出現一次'
            : phase === 'COUNTDOWN'
              ? '即將開始'
              : ''}
      </div>
    );
  }

  if (question.answerMode === 'choice' && question.options) {
    return (
      <div className="flex h-full flex-col gap-3" data-testid="choice-panel">
        <div className="flex items-center gap-4">
          <span className="font-bold whitespace-nowrap">
            剛才看到的是？
            <span className="text-text-3 ml-2 hidden text-xs sm:inline">按 1–4 或點擊</span>
          </span>
          <div className="flex-1">
            <AnswerTimer />
          </div>
        </div>
        <div className="grid flex-1 grid-cols-2 gap-3">
          {question.options.map((opt, i) => {
            const isExpected = feedback !== null && opt === feedback.expected;
            const isPicked =
              feedback !== null && feedback.submitted === opt && feedback.outcome === 'wrong';
            return (
              <button
                key={`${question.id}-${opt}`}
                type="button"
                data-option={opt}
                disabled={!answering}
                onClick={() => commands.submitChoice(opt)}
                className={`relative min-h-14 touch-manipulation rounded-xl border font-mono text-2xl font-bold tracking-wider disabled:cursor-default sm:text-3xl ${isExpected ? 'border-success bg-success/15' : isPicked ? 'border-danger bg-danger/15' : 'border-border-2 bg-surface enabled:hover:bg-surface-2'}`}
              >
                <kbd className="border-border-2 text-text-3 absolute top-1/2 left-3 hidden -translate-y-1/2 rounded border px-1.5 font-mono text-xs sm:block">
                  {i + 1}
                </kbd>
                {opt}
                {isExpected && <span className="sr-only">（正確答案）</span>}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const slots = Array.from({ length: question.digits }, (_, i) => input[i] ?? '');
  return (
    <div
      className="short:gap-2 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(240px,300px)] sm:grid-rows-[auto_auto_1fr_auto]"
      data-testid="input-panel"
    >
      <div className="flex items-center gap-4 sm:col-start-1">
        <span className="font-bold whitespace-nowrap">輸入剛才看到的 {question.digits} 位數字</span>
        <div className="flex-1">
          <AnswerTimer />
        </div>
      </div>
      <div
        className="flex gap-1.5 sm:col-start-1"
        data-testid="input-slots"
        aria-label={`答案 ${input || '（空白）'}`}
        role="status"
      >
        {slots.map((d, i) => (
          <span
            key={i}
            className={`short:h-10 grid h-12 max-w-14 flex-1 place-items-center rounded-lg border font-mono text-2xl font-extrabold ${i === input.length && answering ? 'border-primary' : 'border-border-2'} ${d ? 'bg-surface-2' : 'bg-bg'}`}
          >
            {d}
          </span>
        ))}
      </div>
      <p className="text-text-3 hidden text-xs sm:col-start-1 sm:block">
        鍵盤：0–9 輸入 · Backspace 刪除 · Delete 清除 · Enter 確認（需輸入完整位數，保留前導零）
      </p>
      <div className="sm:col-start-2 sm:row-span-4 sm:row-start-1">
        <NumberPad onKey={commands.inputKey} disabled={!answering} />
      </div>
      <button
        type="button"
        data-testid="confirm"
        disabled={!answering || !canSubmit}
        onClick={commands.submitInput}
        className="bg-primary text-primary-ink short:h-11 disabled:bg-surface-3 disabled:text-text-3 h-12 rounded-xl font-bold sm:col-start-1 sm:row-start-4"
      >
        確認答案
      </button>
    </div>
  );
}
