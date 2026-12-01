'use client';
/**
 * On-screen number keypad (no native keyboard is ever opened — there is no text input element).
 * Keys are ≥ 44×44 CSS px. Portrait: 3 columns; short landscape: 4 columns to fit the side panel.
 */
import { useI18n } from '@/i18n/i18n-provider';
import { Icon } from '@/ui/icons';
import type { InputKey } from '../domain/answer-validator';
import { useGame } from './game-context';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'backspace'] as const;

export function NumberKeypad({ disabled }: { disabled: boolean }) {
  const { commands } = useGame();
  const { t } = useI18n();
  const press = (k: (typeof KEYS)[number]) => {
    const key: InputKey =
      k === 'clear'
        ? { kind: 'clear' }
        : k === 'backspace'
          ? { kind: 'backspace' }
          : { kind: 'digit', digit: k };
    commands.inputKey(key);
  };
  return (
    <div
      role="group"
      aria-label={t('answer.keypad')}
      className="phone:gap-1.5 land-short:grid-cols-4 land-short:gap-1.5 grid min-h-0 [grid-auto-rows:minmax(44px,1fr)] grid-cols-3 gap-2 [grid-area:pad]"
    >
      {KEYS.map((k) => {
        const fn = k === 'clear' || k === 'backspace';
        return (
          <button
            key={k}
            type="button"
            data-key={k}
            disabled={disabled}
            onClick={() => press(k)}
            aria-label={
              k === 'clear' ? t('answer.clear') : k === 'backspace' ? t('answer.backspace') : k
            }
            className={
              'border-border-2 can-hover:enabled:hover:bg-surface-2 enabled:active:bg-surface-3 grid min-h-11 [touch-action:manipulation] place-items-center rounded-md border transition-colors duration-(--dur-fast) select-none [-webkit-tap-highlight-color:transparent] enabled:active:scale-[.98] disabled:opacity-40 ' +
              (fn
                ? 'bg-surface-2 text-text-2 text-sm font-bold'
                : 'bg-surface text-text land-short:text-[19px] font-mono text-[22px] leading-none font-bold')
            }
          >
            {k === 'backspace' ? (
              <Icon name="backspace" className="size-6" />
            ) : k === 'clear' ? (
              t('answer.clear')
            ) : (
              k
            )}
          </button>
        );
      })}
    </div>
  );
}
