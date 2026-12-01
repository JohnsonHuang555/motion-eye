'use client';
/**
 * Modal dialog: focus moves into the dialog, Tab is trapped, Esc closes, focus returns to the
 * element that opened it. Bottom sheet on narrow screens (Prototype `.dialog`).
 */
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cn } from './cn';
import { Icon, type IconName } from './icons';

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Dialog({
  open,
  title,
  icon = 'info',
  tone = 'primary',
  children,
  actions,
  onClose,
  testId,
}: {
  open: boolean;
  title: string;
  icon?: IconName | undefined;
  tone?: 'primary' | 'warn' | 'danger' | undefined;
  children?: ReactNode | undefined;
  actions: ReactNode;
  onClose: () => void;
  testId?: string | undefined;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const items = () => [...(node?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    // Initial focus: the element marked data-autofocus, else the first focusable.
    (node?.querySelector<HTMLElement>('[data-autofocus]') ?? items()[0])?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const list = items();
      if (list.length === 0) return;
      const first = list[0]!;
      const last = list[list.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="bg-scrim animate-fade-in fixed inset-0 z-(--z-dialog) grid place-items-center p-5 max-sm:items-end max-sm:p-0"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={children ? bodyId : undefined}
        data-testid={testId}
        className={cn(
          'bg-surface border-border-2 shadow-2 animate-pop-in max-h-[calc(100%-40px)] w-[min(460px,100%)] overflow-auto rounded-xl border p-7',
          'max-sm:w-full max-sm:rounded-t-xl max-sm:rounded-b-none max-sm:pb-[calc(24px+var(--safe-bottom))]',
        )}
      >
        <div
          className={cn(
            'mb-[18px] grid size-[52px] place-items-center rounded-[14px]',
            tone === 'warn'
              ? 'bg-warning-soft text-warning'
              : tone === 'danger'
                ? 'bg-danger-soft text-danger'
                : 'bg-primary-soft text-primary',
          )}
        >
          <Icon name={icon} className="size-[26px]" />
        </div>
        <h2 id={titleId} className="text-[22px] font-extrabold">
          {title}
        </h2>
        {children && (
          <div id={bodyId} className="text-text-2 mt-2.5">
            {children}
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-2.5 max-sm:flex-col-reverse max-sm:[&>*]:w-full">
          {actions}
        </div>
      </div>
    </div>
  );
}
