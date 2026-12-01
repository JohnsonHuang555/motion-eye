import type { ComponentProps } from 'react';
import { cn } from './cn';
import { Icon, type IconName } from './icons';

/** 44×44 icon button. `label` is the accessible name (required — there is no visible text). */
export function IconButton({
  icon,
  label,
  className,
  type = 'button',
  ...rest
}: { icon: IconName; label: string } & Omit<ComponentProps<'button'>, 'children' | 'aria-label'>) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'border-border bg-surface text-text-2 inline-grid size-11 flex-none place-items-center rounded-md border',
        'can-hover:hover:bg-surface-2 can-hover:hover:text-text can-hover:hover:border-border-2 active:bg-surface-3 transition-colors duration-(--dur-fast)',
        'disabled:opacity-40',
        className,
      )}
      {...rest}
    >
      <Icon name={icon} className="size-[22px]" />
    </button>
  );
}
