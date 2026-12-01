import { useId, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { useDialogA11y } from '../../hooks/useDialogA11y';

const MAX_WIDTHS = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export function Modal({
  open,
  onClose,
  title,
  description,
  size = 'md',
  preventBackdropClose = false,
  hideCloseButton = false,
  children,
  footer,
}) {
  const containerRef = useRef(null);
  const titleId = useId();
  const descId = useId();

  useDialogA11y({
    open,
    containerRef,
    onClose,
    preventEscapeClose: preventBackdropClose,
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
    >
      <div
        className="fixed inset-0 bg-black/65"
        onClick={preventBackdropClose ? undefined : onClose}
        aria-hidden="true"
      />
      <div
        ref={containerRef}
        tabIndex={-1}
        className={cn(
          'relative z-10 flex max-h-[90vh] w-full flex-col rounded-panel border border-strong bg-surface shadow-floating focus:outline-none',
          MAX_WIDTHS[size] || MAX_WIDTHS.md
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-hairline px-5 py-4">
          <div className="min-w-0">
            <h3 id={titleId} className="text-base font-semibold text-ink">
              {title}
            </h3>
            {description && (
              <p id={descId} className="mt-0.5 text-xs text-ink-secondary">
                {description}
              </p>
            )}
          </div>
          {!hideCloseButton && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-ink-secondary transition-colors duration-150 hover:bg-hovertint hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-hairline px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
