import type { ReactNode } from 'react';
import { cn } from './cn';
import { Icon, type IconName } from './icons';

export type BadgeTone = 'neutral' | 'primary' | 'blue' | 'warn' | 'danger' | 'success' | 'soon';

const TONE: Record<BadgeTone, string> = {
  neutral: 'bg-surface-3 text-text-2',
  primary: 'bg-primary-soft text-primary',
  blue: 'bg-secondary-soft text-secondary',
  warn: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  success: 'bg-success-soft text-success',
  soon: 'bg-transparent text-warning border border-dashed border-warning/55',
};

export function Badge({
  tone = 'neutral',
  icon,
  children,
  className,
}: {
  tone?: BadgeTone | undefined;
  icon?: IconName | undefined;
  children: ReactNode;
  className?: string | undefined;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-[6px] px-[9px] text-xs font-bold tracking-[.01em] whitespace-nowrap',
        TONE[tone],
        className,
      )}
    >
      {icon && <Icon name={icon} className="size-3.5" />}
      {children}
    </span>
  );
}
