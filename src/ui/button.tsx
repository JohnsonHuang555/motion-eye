import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from './cn';
import { Icon, type IconName } from './icons';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';

const VARIANT: Record<ButtonVariant, string> = {
  primary:
    'bg-primary text-primary-ink can-hover:hover:bg-primary-hover active:bg-primary-press disabled:bg-surface-3 disabled:text-text-2',
  secondary:
    'bg-surface-2 text-text border-border-2 can-hover:hover:bg-surface-3 can-hover:hover:border-border-3 active:bg-surface',
  ghost:
    'bg-transparent text-text-2 can-hover:hover:text-text can-hover:hover:bg-surface active:bg-surface-2',
  danger:
    'bg-transparent text-danger border-danger/45 can-hover:hover:bg-danger-soft active:bg-danger/20',
};
const SIZE: Record<ButtonSize, string> = {
  sm: 'h-10 px-3.5 text-sm rounded-[10px] gap-2 [&_svg]:size-[18px]',
  md: 'h-12 px-[22px] text-[15.5px] rounded-md gap-2.5 [&_svg]:size-5',
  lg: 'h-[60px] px-[30px] text-lg rounded-[14px] gap-2.5 [&_svg]:size-5',
  xl: 'h-[68px] px-9 text-xl rounded-lg gap-2.5 [&_svg]:size-6',
};

export function buttonClass(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  block = false,
) {
  return cn(
    'relative inline-flex items-center justify-center border border-transparent font-bold whitespace-nowrap no-underline select-none',
    'transition-[background,border-color,color,transform] duration-(--dur-fast) active:translate-y-px',
    'disabled:opacity-80 disabled:translate-y-0 [-webkit-tap-highlight-color:transparent]',
    VARIANT[variant],
    SIZE[size],
    block && 'w-full',
  );
}

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName | undefined;
  /** Keyboard shortcut hint (hidden on touch devices). */
  kbd?: string | undefined;
  block?: boolean;
  children: ReactNode;
}

function Inner({ icon, kbd, children }: Pick<CommonProps, 'icon' | 'kbd' | 'children'>) {
  return (
    <>
      {icon && <Icon name={icon} />}
      <span>{children}</span>
      {kbd && (
        <kbd className="can-hover:inline-grid hidden border-current/25 bg-black/10 text-current">
          {kbd}
        </kbd>
      )}
    </>
  );
}

export function Button({
  variant,
  size,
  icon,
  kbd,
  block,
  className,
  children,
  type = 'button',
  ...rest
}: CommonProps & Omit<ComponentProps<'button'>, 'children'>) {
  return (
    <button type={type} className={cn(buttonClass(variant, size, block), className)} {...rest}>
      <Inner icon={icon} kbd={kbd}>
        {children}
      </Inner>
    </button>
  );
}

export function ButtonLink({
  variant,
  size,
  icon,
  kbd,
  block,
  className,
  children,
  ...rest
}: CommonProps & Omit<ComponentProps<typeof Link>, 'children'>) {
  return (
    <Link className={cn(buttonClass(variant, size, block), className)} {...rest}>
      <Inner icon={icon} kbd={kbd}>
        {children}
      </Inner>
    </Link>
  );
}
