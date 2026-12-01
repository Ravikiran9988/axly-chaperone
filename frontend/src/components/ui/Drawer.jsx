import { useId, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { useDialogA11y } from '../../hooks/useDialogA11y';

const WIDTHS = {
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-3xl',
};

export function Drawer({ open, onClose, title, subtitle, width = 'lg', children, footer }) {
  const containerRef = useRef(null);
  const titleId = useId();
  const subtitleId = useId();

  useDialogA11y({ open, containerRef, onClose });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined}
    >
      <div className="fixed inset-0 bg-black/60" onClick={onClose} aria-hidden="true" />
      <div
        ref={containerRef}
        tabIndex={-1}
        className={cn(
          'relative z-10 flex h-full w-full flex-col border-l border-strong bg-surface shadow-floating focus:outline-none',
          WIDTHS[width] || WIDTHS.lg
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-hairline px-6 py-4">
          <div className="min-w-0">
            <h3 id={titleId} className="truncate text-base font-semibold text-ink">
              {title}
            </h3>
            {subtitle && (
              <p id={subtitleId} className="mt-0.5 truncate text-xs text-ink-secondary">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-ink-secondary transition-colors duration-150 hover:bg-hovertint hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline px-6 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
