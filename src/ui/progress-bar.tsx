import { cn } from './cn';

/** Static progress bar (0–100). For the answer countdown see game AnswerTimer (rAF, no re-render). */
export function ProgressBar({
  value,
  tone = 'primary',
  label,
  className,
}: {
  value: number;
  tone?: 'primary' | 'blue' | 'warn' | undefined;
  label: string;
  className?: string | undefined;
}) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v)}
      className={cn('bg-surface-3 h-2 overflow-hidden rounded-full', className)}
    >
      <i
        className={cn(
          'block h-full rounded-full',
          tone === 'primary' ? 'bg-primary' : tone === 'blue' ? 'bg-secondary' : 'bg-warning',
        )}
        style={{ width: `${v}%` }}
      />
    </div>
  );
}
