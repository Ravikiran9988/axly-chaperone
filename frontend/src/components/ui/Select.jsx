import { forwardRef, useId } from 'react';
import { cn } from '../../utils/cn';

export const Select = forwardRef(function Select(
  { label, error, hint, className, id, children, ...props },
  ref
) {
  const generatedId = useId();
  const selectId = id || generatedId;

  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={selectId} className="block text-xs font-medium text-ink-secondary">
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={selectId}
        className={cn(
          'block w-full rounded-control border border-strong bg-inset px-3 py-2 text-sm text-ink transition-colors duration-150 ease-ledger focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40 disabled:cursor-not-allowed disabled:opacity-60',
          error &&
            'border-[var(--status-danger-fg)] focus-visible:border-[var(--status-danger-fg)] focus-visible:ring-[var(--status-danger-border)]',
          className
        )}
        aria-invalid={Boolean(error)}
        {...props}
      >
        {children}
      </select>
      {error ? (
        <p className="text-xs font-medium text-[var(--status-danger-fg)]" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-ink-secondary">{hint}</p>
      )}
    </div>
  );
});
