'use client';
/**
 * Four options, 2×2 (Lv.1–6). One tap/click submits immediately; the engine settles each question
 * once, and buttons are disabled after settlement. Keyboard: 1–4 (hint hidden on touch devices).
 * Correctness marks appear only in FEEDBACK (after settlement) — never earlier.
 */
import { useI18n } from '@/i18n/i18n-provider';
import { cn } from '@/ui/cn';
import { Icon } from '@/ui/icons';
import { AnswerTimer } from './answer-timer';
import { useGame, useGameSnapshot } from './game-context';

export function AnswerOptions() {
  const { commands } = useGame();
  const { t } = useI18n();
  const options = useGameSnapshot((s) => s.question?.options ?? []);
  const feedback = useGameSnapshot((s) => (s.phase === 'FEEDBACK' ? s.feedback : null));
  const answering = useGameSnapshot((s) => s.phase === 'ANSWERING');

  return (
    <div className="phone:justify-end phone:gap-2 land-short:gap-1.5 flex h-full flex-col gap-3.5">
      <div className="phone:mb-auto phone:gap-3 flex items-center gap-5">
        <span className="phone:text-[15px] land-short:text-sm text-[17px] font-bold whitespace-nowrap">
          {t('answer.choiceQuestion')}
          <small className="text-text-3 can-hover:inline ml-2 hidden text-[13px] font-semibold">
            {t('answer.choiceHint')}
          </small>
        </span>
        <AnswerTimer />
      </div>
      <div
        role="group"
        aria-label={t('answer.optionsLabel')}
        className="phone:flex-none phone:grid-rows-[repeat(2,minmax(64px,104px))] phone:gap-2.5 land-short:gap-2 grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-3"
      >
        {options.map((o, i) => {
          const isExpected = feedback !== null && o === feedback.expected;
          const isWrongPick = feedback !== null && o === feedback.submitted && !isExpected;
          return (
            <button
              key={o}
              type="button"
              data-option={o}
              disabled={!answering}
              onClick={() => commands.submitChoice(o)}
              aria-label={t('answer.optionAria', { n: i + 1, value: o.split('').join(' ') })}
              className={cn(
                'border-border-2 bg-surface text-text relative flex min-h-14 items-center justify-center rounded-[14px] border font-mono text-[clamp(28px,3.2vw,40px)] leading-none font-bold tracking-[.06em] tabular-nums',
                '[touch-action:manipulation] transition-[background,border-color,transform] duration-(--dur-fast) [-webkit-tap-highlight-color:transparent]',
                'can-hover:enabled:hover:bg-surface-2 can-hover:enabled:hover:border-border-3 enabled:active:bg-surface-3 enabled:active:scale-[.985]',
                'phone:text-[clamp(24px,8vw,32px)] land-short:min-h-11 land-short:text-2xl',
                feedback && !isExpected && !isWrongPick && 'opacity-40',
                isExpected && 'border-success bg-success-soft',
                isWrongPick && 'border-danger bg-danger-soft',
              )}
            >
              <kbd className="can-hover:inline-grid land-short:hidden absolute top-1/2 left-3.5 hidden h-[26px] min-w-[26px] -translate-y-1/2 text-[13px]">
                {i + 1}
              </kbd>
              <span>{o}</span>
              {(isExpected || isWrongPick) && (
                <span className="absolute top-1/2 right-3.5 grid size-7 -translate-y-1/2 place-items-center">
                  <Icon
                    name={isExpected ? 'check' : 'x'}
                    strokeWidth={3}
                    className={cn('size-[22px]', isExpected ? 'text-success' : 'text-danger')}
                  />
                  <span className="sr-only">
                    {isExpected ? t('fb.correctAnswerMark') : t('fb.yourWrongPick')}
                  </span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
