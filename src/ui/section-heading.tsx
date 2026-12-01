import type { ReactNode } from 'react';
import { cn } from './cn';

export function SectionHeading({
  id,
  step,
  children,
  trailing,
  className,
}: {
  id?: string | undefined;
  step?: number | undefined;
  children: ReactNode;
  trailing?: ReactNode | undefined;
  className?: string | undefined;
}) {
  return (
    <div className={cn('mb-4 flex items-baseline justify-between gap-3', className)}>
      <h2 id={id} className="flex items-center text-xl font-bold">
        {step !== undefined && (
          <span className="bg-primary-soft text-primary mr-2.5 inline-grid size-[26px] place-items-center rounded-sm font-mono text-sm font-extrabold">
            {step}
          </span>
        )}
        {children}
      </h2>
      {trailing}
    </div>
  );
}
