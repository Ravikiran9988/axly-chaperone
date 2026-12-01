import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '../../utils/cn';

export function CopyButton({ value, label = 'Copy', className, iconOnly = false }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(String(value));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = String(value);
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Copied to clipboard' : `Copy ${label}`}
      aria-label={copied ? 'Copied' : `Copy ${label}`}
      className={cn(
        'inline-flex min-h-[28px] items-center gap-1 rounded-control border border-strong bg-inset px-2 py-1 text-xs font-medium text-ink-secondary transition-colors duration-150 ease-ledger hover:bg-hovertint hover:text-ink',
        copied && 'status-badge-success',
        className
      )}
    >
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      {!iconOnly && <span>{copied ? 'Copied' : label}</span>}
    </button>
  );
}
