'use client';
/**
 * Fixed-size answer region (Prototype `.controls`). Its box never changes between phases, so
 * switching between idle / four options / typed input / feedback cannot resize the stage.
 */
import { useI18n } from '@/i18n/i18n-provider';
import { Icon, type IconName } from '@/ui/icons';
import { AnswerInput } from './answer-input';
import { AnswerOptions } from './answer-options';
import { useGameSnapshot } from './game-context';

export function AnswerArea() {
  const { t } = useI18n();
  const phase = useGameSnapshot((s) => s.phase);
  const question = useGameSnapshot((s) => s.question);
  const notice = useGameSnapshot((s) => s.readyStage === 'notice');
  const showAnswers = (phase === 'ANSWERING' || phase === 'FEEDBACK') && question !== null;

  let idle: [IconName, string] = ['eye', t('idle.ready')];
  if (phase === 'READY' && notice) idle = ['keyboard', t('idle.switch')];
  else if ((phase === 'READY' || phase === 'PLAYING') && question)
    idle = [
      'target',
      question.answerMode === 'input'
        ? t('idle.watchInput', { n: question.digits })
        : t('idle.watchChoice'),
    ];

  return (
    <section
      aria-label={t('answer.regionLabel')}
      data-testid="answer-area"
      className="relative flex min-h-0 flex-col"
    >
      {showAnswers ? (
        question.answerMode === 'choice' ? (
          <AnswerOptions />
        ) : (
          <AnswerInput />
        )
      ) : (
        <div className="border-border text-text-3 grid h-full place-items-center rounded-lg border border-dashed p-4 text-center font-semibold">
          <div className="flex items-center gap-2.5">
            <Icon name={idle[0]} className="size-5 flex-none" />
            <span>{idle[1]}</span>
          </div>
        </div>
      )}
    </section>
  );
}
