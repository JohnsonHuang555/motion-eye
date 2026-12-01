import type { ComponentProps, ReactNode } from 'react';
import { cn } from './cn';
import { Icon, type IconName } from './icons';

export function Card({ className, tight, ...rest }: ComponentProps<'div'> & { tight?: boolean }) {
  return (
    <div
      className={cn('bg-surface border-border rounded-lg border', tight ? 'p-4' : 'p-6', className)}
      {...rest}
    />
  );
}

/** Card with a header row (title + optional trailing content). */
export function Panel({
  title,
  icon,
  trailing,
  children,
  className,
  bodyClassName,
}: {
  title: ReactNode;
  icon?: IconName | undefined;
  trailing?: ReactNode | undefined;
  children: ReactNode;
  className?: string | undefined;
  bodyClassName?: string | undefined;
}) {
  return (
    <section
      className={cn('bg-surface border-border overflow-hidden rounded-lg border', className)}
    >
      <header className="border-border flex items-center justify-between gap-3 border-b px-5 py-4">
        <h2 className="flex items-center gap-2 text-base font-bold whitespace-nowrap">
          {icon && <Icon name={icon} className="text-text-2 size-[18px]" />}
          {title}
        </h2>
        {trailing}
      </header>
      <div className={cn('p-5', bodyClassName)}>{children}</div>
    </section>
  );
}
