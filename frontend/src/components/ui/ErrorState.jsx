import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from './Button';

export function ErrorState({
  title = 'Failed to load data',
  error,
  onRetry,
}) {
  const message =
    error?.message || 'An unexpected error occurred while querying the Chaperone API.';

  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-panel border px-6 py-10 text-center [background-color:var(--status-danger-bg)] [border-color:var(--status-danger-border)]"
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-control border status-badge-danger">
        <AlertCircle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-lg text-xs text-ink-secondary">{message}</p>
      {error?.code && (
        <p className="mt-1.5 font-mono text-xs font-medium [color:var(--status-danger-fg)]">
          Code: {error.code}
          {error.correlationId ? ` • Correlation: ${error.correlationId}` : ''}
        </p>
      )}
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-4">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </Button>
      )}
    </div>
  );
}
