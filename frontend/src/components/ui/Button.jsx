import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';

const VARIANTS = {
  primary:
    'bg-accent text-accent-ink hover:bg-accent-hover active:opacity-90 border border-transparent',
  secondary:
    'bg-rail text-ink hover:bg-hovertint border border-strong',
  outline:
    'bg-surface text-ink hover:bg-hovertint border border-strong',
  danger:
    '[background-color:var(--status-danger-solid)] [color:var(--status-danger-solid-ink)] hover:opacity-90 active:opacity-85 border border-transparent',
  success:
    '[background-color:var(--status-allow-solid)] [color:var(--status-allow-solid-ink)] hover:opacity-90 active:opacity-85 border border-transparent',
  ghost:
    'bg-transparent text-ink-secondary hover:bg-hovertint hover:text-ink border border-transparent',
};

const SIZES = {
  xs: 'h-7 px-2.5 text-xs gap-1.5',
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-9 px-4 text-sm gap-2',
  lg: 'h-10 px-5 text-sm gap-2',
};

export const Button = forwardRef(function Button(
  {
    variant = 'primary',
    size = 'md',
    isLoading = false,
    disabled = false,
    type = 'button',
    className,
    children,
    ...props
  },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || isLoading}
      className={cn(
        'inline-flex items-center justify-center rounded-control font-medium transition-colors duration-150 ease-ledger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:cursor-not-allowed disabled:opacity-50',
        VARIANTS[variant] || VARIANTS.primary,
        SIZES[size] || SIZES.md,
        className
      )}
      {...props}
    >
      {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
});
