import { forwardRef, useId } from 'react';
import { cn } from '../../utils/cn';

export const Input = forwardRef(function Input(
  { label, error, hint, mono = false, className, id, ...props },
  ref
) {
  const generatedId = useId();
  const inputId = id || generatedId;

  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-ink-secondary">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        className={cn(
          'block w-full rounded-control border border-strong bg-inset px-3 py-2 text-sm text-ink placeholder:text-ink-muted transition-colors duration-150 ease-ledger focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40 disabled:cursor-not-allowed disabled:opacity-60',
          mono && 'font-mono text-xs',
          error &&
            'border-[var(--status-danger-fg)] focus-visible:border-[var(--status-danger-fg)] focus-visible:ring-[var(--status-danger-border)]',
          className
        )}
        aria-invalid={Boolean(error)}
        {...props}
      />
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

export const Textarea = forwardRef(function Textarea(
  { label, error, hint, className, id, rows = 3, ...props },
  ref
) {
  const generatedId = useId();
  const inputId = id || generatedId;

  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-ink-secondary">
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={inputId}
        rows={rows}
        className={cn(
          'block w-full rounded-control border border-strong bg-inset px-3 py-2 text-sm text-ink placeholder:text-ink-muted transition-colors duration-150 ease-ledger focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40 disabled:cursor-not-allowed disabled:opacity-60',
          error &&
            'border-[var(--status-danger-fg)] focus-visible:border-[var(--status-danger-fg)] focus-visible:ring-[var(--status-danger-border)]',
          className
        )}
        aria-invalid={Boolean(error)}
        {...props}
      />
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
