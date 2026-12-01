'use client';
/**
 * READY phase. Normally only the fixation mark (drawn in the stage layer) — low distraction, nothing
 * about the upcoming answer. On the first typed question (Lv.6 → Lv.7) the engine adds a fixed
 * 2.5 s mode-switch notice; the answer clock is not running during it (Phase 2A rule).
 */
import { useI18n } from '@/i18n/i18n-provider';
import { Icon } from '@/ui/icons';
import { ANSWER_TIME_MS_BY_MODE } from '../presentation/answer-times';
import { useGameSnapshot } from './game-context';

export function ReadyOverlay() {
  const { t } = useI18n();
  const notice = useGameSnapshot((s) => s.phase === 'READY' && s.modeSwitchNotice);
  const question = useGameSnapshot((s) => (s.phase === 'READY' ? s.question : null));
  if (!question) return null;
  if (!notice)
    return question.answerMode === 'input' ? (
      <div className="text-text-2 pointer-events-none absolute inset-x-0 bottom-[6%] px-3 text-center text-[clamp(12px,2.1cqi,21px)] font-semibold">
        {t('ready.inputHint', { n: question.digits })}
      </div>
    ) : null;
  return (
    <div className="absolute inset-0 grid place-items-center bg-[rgb(5_9_18/.94)] p-[clamp(8px,3cqi,24px)]">
      <div
        data-testid="mode-switch-notice"
        role="status"
        className="bg-surface border-border-2 animate-pop-in w-[min(520px,100%)] rounded-[clamp(12px,2.4cqi,24px)] border p-[clamp(12px,2.8cqi,28px)] text-center"
      >
        <span className="bg-secondary-soft text-secondary inline-flex h-6 items-center gap-1.5 rounded-[6px] px-2 text-xs font-bold">
          <Icon name="keyboard" className="size-3.5" />
          Lv.{question.level}
        </span>
        <p className="mt-[clamp(6px,1.2cqi,12px)] text-[clamp(15px,2.6cqi,26px)] leading-tight font-extrabold">
          {t('notice.title')}
        </p>
        <p className="text-text-2 mt-[clamp(4px,1cqi,10px)] text-[clamp(12px,1.7cqi,16px)]">
          {t('notice.text', {
            n: question.digits,
            sec: ANSWER_TIME_MS_BY_MODE.input / 1000,
          })}
        </p>
        <div
          aria-hidden="true"
          className="bg-bg border-border mt-[clamp(8px,2cqi,20px)] grid grid-cols-[1fr_auto_1fr] items-center gap-3.5 rounded-[14px] border p-[clamp(8px,1.6cqi,16px)] max-[420px]:hidden"
        >
          <div className="text-text-2 flex flex-col items-center gap-2 text-[13px]">
            <span className="grid grid-cols-2 gap-1">
              {[0, 1, 2, 3].map((i) => (
                <i
                  key={i}
                  className="border-border-2 bg-surface block h-[18px] w-[26px] rounded border"
                />
              ))}
            </span>
            {t('notice.before', { sec: ANSWER_TIME_MS_BY_MODE.choice / 1000 })}
          </div>
          <Icon name="chev" className="text-primary size-[22px]" />
          <div className="text-text-2 flex flex-col items-center gap-2 text-[13px]">
            <span className="flex gap-[3px]">
              {[0, 1, 2].map((i) => (
                <i
                  key={i}
                  className="border-border-2 bg-surface block h-[22px] w-4 rounded border"
                />
              ))}
            </span>
            {t('notice.after', { sec: ANSWER_TIME_MS_BY_MODE.input / 1000 })}
          </div>
        </div>
      </div>
    </div>
  );
}
