import { cn } from '../../utils/cn';

const BADGE_CLASSES = {
  neutral: 'status-badge-neutral',
  success: 'status-badge-success',
  danger: 'status-badge-danger',
  warning: 'status-badge-warning',
  info: 'status-badge-info',
  critical: 'status-badge-critical ring-1 ring-inset ring-[var(--status-critical-border)]',
};

export function Badge({ tone = 'neutral', className, children }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-control border px-2 py-0.5 text-xs font-medium tracking-wide whitespace-nowrap',
        BADGE_CLASSES[tone] || BADGE_CLASSES.neutral,
        className
      )}
    >
      {children}
    </span>
  );
}
