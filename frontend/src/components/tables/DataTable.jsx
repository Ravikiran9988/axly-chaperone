import { cn } from '../../utils/cn';
import { TableSkeleton } from '../ui/Skeleton';
import { EmptyState } from '../ui/EmptyState';
import { ErrorState } from '../ui/ErrorState';

const INTERACTIVE_SELECTOR = 'button, a, input, select, textarea, [role="button"]';

export function DataTable({
  columns,
  rows,
  rowKey = 'id',
  isLoading = false,
  error = null,
  onRetry,
  emptyTitle = 'No records found',
  emptyDescription = 'No items match the current filters.',
  emptyIcon,
  emptyAction,
  onRowClick,
  rowClassName,
}) {
  if (isLoading) {
    return <TableSkeleton rows={6} cols={Math.min(columns.length, 6)} />;
  }

  if (error) {
    return (
      <div className="p-4">
        <ErrorState error={error} onRetry={onRetry} />
      </div>
    );
  }

  if (!rows || rows.length === 0) {
    return (
      <EmptyState
        icon={emptyIcon}
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-hairline bg-rail">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={cn(
                  'whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-ink-secondary',
                  col.headerClassName
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-subtle)]">
          {rows.map((row, idx) => {
            const key = typeof rowKey === 'function' ? rowKey(row, idx) : row[rowKey];
            const extraRowClass = typeof rowClassName === 'function' ? rowClassName(row) : rowClassName;

            const handleRowClick = onRowClick
              ? (event) => {
                  if (event.target.closest(INTERACTIVE_SELECTOR)) return;
                  onRowClick(row);
                }
              : undefined;

            const handleRowKeyDown = onRowClick
              ? (event) => {
                  if (event.target !== event.currentTarget && event.target.closest(INTERACTIVE_SELECTOR)) {
                    return;
                  }
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onRowClick(row);
                  }
                }
              : undefined;

            return (
              <tr
                key={key}
                tabIndex={onRowClick ? 0 : undefined}
                onClick={handleRowClick}
                onKeyDown={handleRowKeyDown}
                className={cn(
                  'transition-colors duration-150 ease-ledger hover:bg-hovertint/60',
                  onRowClick &&
                    'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-text',
                  extraRowClass
                )}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cn(
                      'px-4 py-3 text-[13px] text-ink-secondary',
                      col.cellClassName
                    )}
                  >
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
