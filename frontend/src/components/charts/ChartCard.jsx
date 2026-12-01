import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { ErrorState } from '../ui/ErrorState';
import { Skeleton } from '../ui/Skeleton';

/**
 * Shared container for telemetry charts with consistent loading, empty, error,
 * and accessible summary footer states.
 */
export function ChartCard({
  title,
  description,
  isLoading = false,
  error = null,
  onRetry,
  isEmpty = false,
  emptyIcon,
  emptyTitle,
  emptyDescription,
  footer = null,
  children,
}) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
      </CardHeader>
      <CardContent className="min-w-0">
        {isLoading ? (
          <Skeleton className="h-56 w-full" />
        ) : error ? (
          <ErrorState error={error} onRetry={onRetry} />
        ) : isEmpty ? (
          <EmptyState
            icon={emptyIcon}
            title={emptyTitle}
            description={emptyDescription}
            className="py-10"
          />
        ) : (
          <>
            <div className="h-56 w-full min-w-0">{children}</div>
            {footer && (
              <div className="mt-3 border-t border-hairline pt-2.5 text-xs text-ink-secondary">
                {footer}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
