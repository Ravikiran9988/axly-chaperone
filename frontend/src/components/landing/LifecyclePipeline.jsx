import { useId, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FolderLock,
  KeyRound,
  Link2,
  ScanEye,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';

const LIFECYCLE_STEPS = [
  {
    step: 1,
    name: 'Authenticate',
    summary: 'Identify the agent.',
    icon: KeyRound,
    module: 'backend/app/security/authentication.py',
    detail:
      'REST callers authenticate via X-Agent-Key (PBKDF2-HMAC-SHA256 with optional pepper and constant-time compare). MCP callers resolve credentials strictly out of band from server bindings—never from LLM tool arguments.',
    invariant: 'Disabled or invalid agents fail closed before policy matching.',
  },
  {
    step: 2,
    name: 'Evaluate',
    summary: 'Apply deterministic authorization policies.',
    icon: ShieldCheck,
    module: 'backend/app/security/policy_engine.py',
    detail:
      'Resource paths, email recipients, and database identifiers are normalized and cross-checked against nested tool arguments. PolicyEngine applies EXPLICIT_DENY > REQUIRE_APPROVAL > ALLOW > DEFAULT_DENY without calling an LLM.',
    invariant: 'Explicit deny cannot be overridden by any allow rule.',
  },
  {
    step: 3,
    name: 'Approve',
    summary: 'Request human review when required.',
    icon: UserCheck,
    module: 'backend/app/approvals/service.py',
    detail:
      'Sensitive operations pause at 202 PENDING with a canonical SHA-256 payload_hash and configurable TTL. Authenticated approvers review redacted parameters in the governance console, where identity derives strictly server-side.',
    invariant: 'Atomic SQL claim prevents concurrent approval replay races (409 Conflict).',
  },
  {
    step: 4,
    name: 'Execute',
    summary: 'Use controlled tool adapters.',
    icon: FolderLock,
    module: 'backend/app/execution/dispatcher.py',
    detail:
      'Approved requests execute under bounded timeouts through narrow adapters: sandboxed file I/O (POSIX O_NOFOLLOW/dir_fd and Win32 handle checks), allowlisted demo database operations, or the local mock email store.',
    invariant: 'No arbitrary shell execution or raw SQL queries are exposed.',
  },
  {
    step: 5,
    name: 'Verify',
    summary: 'Independently inspect the resulting state.',
    icon: ScanEye,
    module: 'backend/app/verification/engine.py',
    detail:
      'VerificationEngine re-inspects sandbox file SHA-256 digests, byte lengths, sorted directory manifests, demo DB mutations, and mock email records independently instead of trusting adapter success flags.',
    invariant: 'Faulty or lying adapters that skip expected writes are flagged FAILED.',
  },
  {
    step: 6,
    name: 'Audit',
    summary: 'Record the decision and execution history.',
    icon: Link2,
    module: 'backend/app/services/audit_service.py',
    detail:
      'Every outcome allocates a monotonic chain_seq and links previous_hash into a canonical SHA-256 record_hash spanning policy and execution metadata, backed by PostgreSQL append-only triggers.',
    invariant: 'Row edits, deletions, and sequence gaps fail integrity verification.',
  },
];

export function LifecyclePipeline() {
  const [activeIndex, setActiveIndex] = useState(0);
  const tabRefs = useRef([]);
  const idPrefix = useId();
  const current = LIFECYCLE_STEPS[activeIndex];
  const CurrentIcon = current.icon;
  const activeTabId = `${idPrefix}-stage-${current.step}`;
  const panelId = `${idPrefix}-panel`;

  const focusStep = (nextIndex) => {
    setActiveIndex(nextIndex);
    window.requestAnimationFrame(() => {
      tabRefs.current[nextIndex]?.focus();
    });
  };

  const handleKeyDown = (event, idx) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      focusStep((idx + 1) % LIFECYCLE_STEPS.length);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      focusStep((idx - 1 + LIFECYCLE_STEPS.length) % LIFECYCLE_STEPS.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusStep(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusStep(LIFECYCLE_STEPS.length - 1);
    }
  };

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Six-stage Chaperone request lifecycle"
        className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6"
      >
        {LIFECYCLE_STEPS.map((item, idx) => {
          const Icon = item.icon;
          const isSelected = idx === activeIndex;
          const isCryptoStage = item.step === 1 || item.step === 5 || item.step === 6;
          return (
            <button
              key={item.name}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`${idPrefix}-stage-${item.step}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={panelId}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveIndex(idx)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`group flex min-h-[44px] min-w-0 flex-col items-start rounded-panel border p-3.5 text-left transition-colors duration-150 ${
                isSelected
                  ? 'border-[var(--landing-blue)] bg-[var(--landing-elevated)]'
                  : 'border-[var(--landing-border)] bg-[var(--landing-surface)] hover:border-[var(--landing-border-strong)] hover:bg-[var(--landing-hover-tint)]'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span
                  className={`font-mono text-xs font-semibold ${
                    isSelected
                      ? 'text-[var(--landing-blue-text)]'
                      : 'text-[var(--landing-ink-muted)]'
                  }`}
                >
                  {String(item.step).padStart(2, '0')}
                </span>
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isSelected
                      ? isCryptoStage
                        ? 'text-[var(--landing-violet-text)]'
                        : 'text-[var(--landing-blue-text)]'
                      : 'text-[var(--landing-ink-secondary)]'
                  }`}
                  aria-hidden="true"
                />
              </div>
              <span className="mt-2.5 text-sm font-semibold text-[var(--landing-ink)]">
                {item.name}
              </span>
              <span className="mt-1 text-xs leading-relaxed text-[var(--landing-ink-secondary)]">
                {item.summary}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected stage inspector */}
      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={activeTabId}
        className="landing-panel-shadow rounded-panel border border-[var(--landing-border-strong)] bg-[var(--landing-surface)] p-5 sm:p-6"
      >
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-[var(--landing-blue-border)] bg-[var(--landing-blue-soft)] text-[var(--landing-blue-text)]">
                <CurrentIcon className="h-4 w-4" aria-hidden="true" />
              </div>
              <h3 className="text-base font-semibold text-[var(--landing-ink)]">
                {current.step}. {current.name}
              </h3>
              <span className="rounded-control bg-[var(--landing-inset)] px-2 py-0.5 font-mono text-xs text-[var(--landing-violet-text)]">
                {current.module}
              </span>
            </div>

            <p className="mt-3 max-w-[58ch] text-sm leading-relaxed text-[var(--landing-ink-secondary)]">
              {current.detail}
            </p>
            <div className="mt-3 flex items-start gap-2 text-xs font-medium text-[var(--landing-allow-fg)]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{current.invariant}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveIndex(Math.max(0, activeIndex - 1))}
              disabled={activeIndex === 0}
              className="inline-flex h-9 items-center gap-1 rounded-control border border-[var(--landing-border-strong)] bg-[var(--landing-elevated)] px-3 text-xs font-medium text-[var(--landing-ink)] transition-colors hover:bg-[var(--landing-hover-tint)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Previous
            </button>
            <button
              type="button"
              onClick={() => setActiveIndex(Math.min(LIFECYCLE_STEPS.length - 1, activeIndex + 1))}
              disabled={activeIndex === LIFECYCLE_STEPS.length - 1}
              className="inline-flex h-9 items-center gap-1 rounded-control border border-[var(--landing-border-strong)] bg-[var(--landing-elevated)] px-3 text-xs font-medium text-[var(--landing-ink)] transition-colors hover:bg-[var(--landing-hover-tint)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
