import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  isLoading = false,
  details = null,
}) {
  const iconToneStyle =
    variant === 'danger'
      ? 'status-badge-danger'
      : variant === 'success'
        ? 'status-badge-success'
        : 'status-badge-warning';

  return (
    <Modal
      open={open}
      onClose={isLoading ? undefined : onClose}
      title={title}
      size="sm"
      preventBackdropClose={isLoading}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={isLoading}>
            {cancelLabel}
          </Button>
          <Button variant={variant} onClick={onConfirm} isLoading={isLoading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex gap-3">
        <div
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-control border ${iconToneStyle}`}
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="space-y-2 text-sm text-ink-secondary">
          <p>{message}</p>
          {details}
        </div>
      </div>
    </Modal>
  );
}
