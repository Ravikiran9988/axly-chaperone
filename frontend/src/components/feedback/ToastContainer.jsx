import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { cn } from '../../utils/cn';

const VARIANT_STYLES = {
  success: {
    badgeClass: 'border-[var(--status-allow-border)]',
    icon: CheckCircle2,
    iconColor: '[color:var(--status-allow-fg)]',
  },
  error: {
    badgeClass: 'border-[var(--status-danger-border)]',
    icon: XCircle,
    iconColor: '[color:var(--status-danger-fg)]',
  },
  warning: {
    badgeClass: 'border-[var(--status-warn-border)]',
    icon: AlertTriangle,
    iconColor: '[color:var(--status-warn-fg)]',
  },
  info: {
    badgeClass: 'border-[var(--status-info-border)]',
    icon: Info,
    iconColor: '[color:var(--status-info-fg)]',
  },
};

export function ToastContainer() {
  const { toasts, dismissToast } = useToast();

  if (!toasts.length) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const cfg = VARIANT_STYLES[toast.variant] || VARIANT_STYLES.info;
        const Icon = cfg.icon;
        return (
          <div
            key={toast.id}
            role="status"
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-panel border bg-surface p-3.5 shadow-floating',
              cfg.badgeClass
            )}
          >
            <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', cfg.iconColor)} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-ink">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-xs text-ink-secondary">{toast.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-ink-secondary transition-colors duration-150 hover:bg-hovertint hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
