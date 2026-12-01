import { useEffect, useState } from 'react';
import { AlertTriangle, KeyRound, ShieldCheck } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { CopyButton } from '../ui/CopyButton';

export function ApiKeyRevealModal({ open, agentName, keyPrefix, apiKey, onClose }) {
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    if (open) {
      setAcknowledged(false);
    }
  }, [open]);

  if (!open || !apiKey) return null;

  return (
    <Modal
      open={open}
      onClose={acknowledged ? onClose : undefined}
      title="Agent API Key Issued"
      description={`One-time credential for "${agentName}"`}
      size="md"
      preventBackdropClose
      hideCloseButton
      footer={
        <Button onClick={onClose} disabled={!acknowledged}>
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          I Have Saved This Key
        </Button>
      }
    >
      <div className="space-y-4">
        <div
          role="alert"
          className="flex items-start gap-3 rounded-panel border status-badge-warning p-3.5 text-xs"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">Save this API key immediately — it cannot be retrieved again.</p>
            <p>
              AXLY Chaperone hashes agent keys with PBKDF2-HMAC-SHA256 before persistence and never
              stores this credential in browser storage.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
            <span className="flex items-center gap-1.5 font-medium text-ink">
              <KeyRound className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
              X-Agent-Key Secret
            </span>
            {keyPrefix && <span className="font-mono">Prefix: {keyPrefix}</span>}
          </div>
          <div className="flex items-center justify-between gap-2 rounded-control border border-strong bg-inset p-3">
            <code className="min-w-0 break-all font-mono text-xs font-medium [color:var(--status-allow-fg)]">
              {apiKey}
            </code>
            <CopyButton value={apiKey} label="Copy Key" className="shrink-0" />
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-control border border-hairline bg-surface p-3 text-xs font-medium text-ink">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(e) => setAcknowledged(e.target.checked)}
            className="h-4 w-4 rounded border-strong accent-[rgb(var(--accent-solid))]"
          />
          <span>I confirm I have copied this API key to a secure secret manager.</span>
        </label>
      </div>
    </Modal>
  );
}
