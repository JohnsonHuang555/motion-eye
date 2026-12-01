import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';

export function StatCard({
  label,
  value,
  sub,
  icon,
  testId,
  text = false,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode | undefined;
  icon?: IconName | undefined;
  testId?: string | undefined;
  /** Text values (dates, durations): smaller, may wrap — never clipped on narrow screens. */
  text?: boolean | undefined;
}) {
  return (
    <div className="bg-surface border-border flex min-w-0 flex-col gap-1.5 rounded-md border px-5 py-[18px] max-sm:px-4">
      <dt className="text-text-2 flex items-center gap-1.5 text-[13.5px] font-semibold">
        {icon && <Icon name={icon} className="size-4" />}
        {label}
      </dt>
      <dd
        className={
          text
            ? 'm-0 text-[clamp(16px,4.4vw,22px)] leading-[1.2] font-bold break-words'
            : 'm-0 font-mono text-[clamp(20px,6.2vw,28px)] leading-[1.1] font-bold whitespace-nowrap tabular-nums'
        }
        data-testid={testId}
      >
        {value}
      </dd>
      {sub && <dd className="text-text-2 m-0 text-[13px]">{sub}</dd>}
    </div>
  );
}
