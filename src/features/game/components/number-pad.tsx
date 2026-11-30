'use client';
import type { InputKey } from '../domain/answer-validator';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'backspace'] as const;

/** On-screen number pad (no native keyboard is ever opened). Buttons are ≥ 44×44 CSS px. */
export function NumberPad({
  onKey,
  disabled,
}: {
  onKey: (key: InputKey) => void;
  disabled: boolean;
}) {
  return (
    <div className="short:gap-1.5 grid grid-cols-3 gap-2" role="group" aria-label="數字鍵盤">
      {KEYS.map((k) => {
        const label = k === 'clear' ? '清除' : k === 'backspace' ? '⌫' : k;
        const key: InputKey =
          k === 'clear'
            ? { kind: 'clear' }
            : k === 'backspace'
              ? { kind: 'backspace' }
              : { kind: 'digit', digit: k };
        return (
          <button
            key={k}
            type="button"
            data-key={k}
            disabled={disabled}
            aria-label={k === 'backspace' ? '刪除' : k === 'clear' ? '清除' : k}
            onClick={() => onKey(key)}
            className={`border-border-2 active:bg-surface-3 short:h-11 h-12 min-w-11 touch-manipulation rounded-xl border font-mono text-xl font-bold select-none disabled:opacity-40 ${k === 'clear' || k === 'backspace' ? 'bg-surface-2 text-text-2 text-base' : 'bg-surface'}`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
