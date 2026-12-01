'use client';
import { useEffect } from 'react';
import { Icon } from './icons';

/** Single transient message (polite live region). Auto-dismisses after `ms`. */
export function Toast({
  message,
  tone = 'success',
  onDone,
  ms = 2600,
}: {
  message: string | null;
  tone?: 'success' | 'info' | 'error';
  onDone: () => void;
  ms?: number;
}) {
  useEffect(() => {
    if (!message) return;
    const id = window.setTimeout(onDone, ms);
    return () => window.clearTimeout(id);
  }, [message, ms, onDone]);
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[calc(var(--safe-top)+76px)] z-(--z-toast) flex justify-center px-4"
    >
      {message && (
        <div className="bg-surface-3 border-border-2 shadow-1 animate-pop-in pointer-events-auto flex max-w-[440px] items-center gap-2.5 rounded-md border px-4 py-3 text-[14.5px] font-semibold">
          <Icon
            name={tone === 'success' ? 'check' : tone === 'error' ? 'alert' : 'info'}
            className={
              tone === 'success'
                ? 'text-success size-5'
                : tone === 'error'
                  ? 'text-danger size-5'
                  : 'text-secondary size-5'
            }
          />
          {message}
        </div>
      )}
    </div>
  );
}
