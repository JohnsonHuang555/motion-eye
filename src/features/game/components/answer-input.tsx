'use client';
/**
 * Typed answer (Lv.7+): one slot per digit (3–8), leading zeros kept, never more digits than the
 * question has. Desktop: physical keyboard (digits, Backspace, Delete, Enter) + on-screen pad.
 * Confirm stays disabled until the answer is complete — the same rule as Enter and the engine.
 */
import { useI18n } from '@/i18n/i18n-provider';
import { Button } from '@/ui/button';
import { cn } from '@/ui/cn';
import { AnswerTimer } from './answer-timer';
import { useGame, useGameSnapshot } from './game-context';
import { NumberKeypad } from './number-keypad';

export function AnswerInput() {
  const { commands } = useGame();
  const { t } = useI18n();
  const digits = useGameSnapshot((s) => s.question?.digits ?? 0);
  const answering = useGameSnapshot((s) => s.phase === 'ANSWERING');
  const feedback = useGameSnapshot((s) => (s.phase === 'FEEDBACK' ? s.feedback : null));
  const input = useGameSnapshot((s) =>
    s.phase === 'FEEDBACK' ? (s.feedback?.submitted ?? '') : s.input,
  );
  const canSubmit = useGameSnapshot((s) => s.canSubmitInput);
  const state = feedback ? (feedback.outcome === 'correct' ? 'correct' : 'wrong') : null;

  return (
    <div
      data-testid="input-panel"
      className="phone:gap-2 land-short:gap-1.5 flex h-full flex-col gap-3.5"
    >
      <div className="phone:gap-3 flex items-center gap-5">
        <span className="phone:text-[15px] land-short:text-sm text-[17px] font-bold whitespace-nowrap">
          {t('answer.inputQuestion', { n: digits })}
        </span>
        <AnswerTimer />
      </div>
      <div className="phone:grid-cols-1 phone:gap-2 phone:[grid-template-areas:'slots''pad''actions'] phone:[grid-template-rows:auto_1fr_auto] land-short:grid-cols-1 land-short:gap-1.5 land-short:[grid-template-areas:'slots''pad''actions'] land-short:[grid-template-rows:auto_1fr_auto] grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(260px,340px)] [grid-template-rows:auto_auto_1fr] gap-x-4 gap-y-3 [grid-template-areas:'slots_pad''hint_pad''actions_pad'] md:max-lg:grid-cols-[minmax(0,1fr)_minmax(240px,300px)]">
        <div
          role="textbox"
          aria-readonly="true"
          aria-label={t('answer.slotsAria', {
            value: input ? input.split('').join(' ') : t('answer.empty'),
            n: input.length,
            max: digits,
          })}
          data-testid="input-slots"
          data-state={state ?? undefined}
          className="phone:gap-1.5 land-short:gap-[5px] flex flex-nowrap gap-2 [grid-area:slots]"
        >
          {Array.from({ length: digits }, (_, i) => {
            const cur = answering && i === input.length;
            return (
              <span
                key={i}
                className={cn(
                  'bg-bg border-border-2 text-text grid h-[72px] max-w-16 flex-1 place-items-center rounded-md border font-mono text-4xl leading-none font-extrabold',
                  'phone:h-[50px] phone:rounded-[10px] phone:text-[clamp(22px,7vw,28px)] land-short:h-11 land-short:text-[22px] short:h-14',
                  i < input.length && 'bg-surface-2',
                  cur && 'border-primary shadow-[inset_0_0_0_1px_var(--color-primary)]',
                  state === 'correct' && 'border-success bg-success-soft',
                  state === 'wrong' && 'border-danger bg-danger-soft',
                )}
              >
                {input[i] ??
                  (cur ? (
                    <i
                      aria-hidden="true"
                      className="bg-primary animate-caret phone:h-6 land-short:h-[22px] block h-[34px] w-0.5"
                    />
                  ) : (
                    ''
                  ))}
              </span>
            );
          })}
        </div>
        <p className="text-text-3 phone:hidden land-short:hidden flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[13.5px] [grid-area:hint]">
          <span className="can-hover:inline-flex hidden items-center gap-1.5 whitespace-nowrap">
            <kbd>0</kbd>–<kbd>9</kbd> {t('answer.hintType')}
          </span>
          <span className="can-hover:inline-flex hidden items-center gap-1.5 whitespace-nowrap">
            <kbd>Backspace</kbd> {t('answer.hintDelete')}
          </span>
          <span className="can-hover:inline-flex hidden items-center gap-1.5 whitespace-nowrap">
            <kbd>Enter</kbd> {t('answer.hintConfirm')}
          </span>
          <span>{t('answer.hintRule', { n: digits })}</span>
        </p>
        <div className="flex items-end gap-2.5 [grid-area:actions] [&>*]:flex-1">
          <Button
            variant="secondary"
            disabled={!answering}
            onClick={() => commands.inputKey({ kind: 'clear' })}
            className="phone:hidden land-short:hidden"
          >
            {t('answer.clear')}
          </Button>
          <Button
            data-testid="confirm"
            disabled={!answering || !canSubmit}
            onClick={() => commands.submitInput()}
            kbd="Enter"
            className="phone:h-12 land-short:h-11 land-short:text-[15px]"
          >
            {t('answer.confirm')}
          </Button>
        </div>
        <NumberKeypad disabled={!answering} />
      </div>
    </div>
  );
}
