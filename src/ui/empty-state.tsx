import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';

export function EmptyState({
  icon = 'layers',
  title,
  text,
  action,
}: {
  icon?: IconName | undefined;
  title: string;
  text?: string | undefined;
  action?: ReactNode | undefined;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <div className="bg-surface-2 text-text-2 grid size-16 place-items-center rounded-[18px]">
        <Icon name={icon} className="size-[30px]" />
      </div>
      <p className="text-lg font-bold">{title}</p>
      {text && <p className="text-text-2 max-w-[44ch]">{text}</p>}
      {action}
    </div>
  );
}
