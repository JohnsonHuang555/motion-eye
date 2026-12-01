'use client';
/**
 * Form controls (Phase 2C) built on native elements so keyboard, touch and screen readers work without
 * extra code: Segmented (radio group), Slider (range input), Switch (checkbox with role="switch").
 * Every target is at least 44 × 44 CSS px.
 */
import { useId, type ReactNode } from 'react';
import { cn } from './cn';

export interface SegmentOption<T extends string> {
  readonly value: T;
  readonly label: ReactNode;
  readonly disabled?: boolean;
  readonly hint?: ReactNode;
}

export function Segmented<T extends string>({
  legend,
  value,
  options,
  onChange,
  name,
  testId,
  hideLegend = false,
}: {
  legend: ReactNode;
  value: T;
  options: readonly SegmentOption<T>[];
  onChange: (v: T) => void;
  name?: string;
  testId?: string;
  hideLegend?: boolean;
}) {
  const auto = useId();
  const group = name ?? auto;
  return (
    <fieldset className="min-w-0" data-testid={testId}>
      <legend className={cn('mb-2 text-sm font-bold', hideLegend && 'sr-only')}>{legend}</legend>
      <div className="bg-bg border-border flex flex-wrap gap-1 rounded-md border p-1">
        {options.map((o) => (
          <label
            key={o.value}
            className={cn(
              'text-text-2 relative flex min-h-11 min-w-11 flex-1 cursor-pointer items-center justify-center rounded-[9px] px-3 text-center text-sm font-semibold whitespace-nowrap',
              'has-checked:bg-surface-3 has-checked:text-text has-focus-visible:outline-focus has-focus-visible:outline-2 has-focus-visible:outline-offset-2',
              'can-hover:hover:text-text',
              o.disabled && 'cursor-not-allowed opacity-55',
            )}
          >
            <input
              type="radio"
              name={group}
              value={o.value}
              checked={value === o.value}
              disabled={o.disabled}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
            {o.hint}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
  testId,
  hint,
}: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
  testId?: string;
  hint?: ReactNode;
}) {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-bold">
          {label}
        </label>
        <output htmlFor={id} className="text-primary font-mono text-[15px] font-bold">
          {format(value)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        data-testid={testId}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="accent-primary h-11 w-full cursor-pointer"
        style={{ '--p': `${pct}%` } as React.CSSProperties}
      />
      {hint && <p className="text-text-2 text-[13px]">{hint}</p>}
    </div>
  );
}

export function Switch({
  label,
  checked,
  onChange,
  disabled,
  testId,
  describedBy,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  testId?: string;
  describedBy?: string;
}) {
  return (
    <label
      className={cn(
        'relative inline-flex min-h-11 min-w-[60px] cursor-pointer items-center justify-center',
        disabled && 'cursor-not-allowed opacity-55',
      )}
    >
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        aria-describedby={describedBy}
        checked={checked}
        disabled={disabled}
        data-testid={testId}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="bg-surface-3 border-border-2 peer-checked:bg-primary peer-checked:border-primary peer-focus-visible:outline-focus relative h-7 w-12 rounded-full border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 after:absolute after:top-[3px] after:left-[3px] after:size-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5"
      />
    </label>
  );
}
