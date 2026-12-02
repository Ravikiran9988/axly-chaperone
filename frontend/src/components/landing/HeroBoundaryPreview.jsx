import { useId, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  FileText,
  KeyRound,
  Lock,
  Mail,
  Shield,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

const SCENARIOS = [
  {
    id: 'allow',
    label: 'Read Invoice',
    decision: 'ALLOW',
    status: 'EXECUTED · VERIFIED',
    httpCode: '200 OK',
    tool: 'file_tool',
    action: 'read',
    resource: 'documents/invoice.txt',
    policyRule: 'allow-read-documents (priority 100)',
    adapterResult: 'Sandboxed handle read (84 bytes); SHA-256 matched',
    toolOutcomeTag: 'EXECUTED',
    tone: 'allow',
  },
  {
    id: 'deny',
    label: 'Injected Read',
    decision: 'DENY',
    status: 'BLOCKED BEFORE EXECUTION',
    httpCode: '403 Forbidden',
    tool: 'file_tool',
    action: 'read',
    resource: 'private/secrets.txt',
    policyRule: 'deny-private-files (priority 500)',
    adapterResult: 'Adapter never invoked; policy rejection sealed in audit log',
    toolOutcomeTag: 'BLOCKED',
    tone: 'deny',
  },
  {
    id: 'approval',
    label: 'Finance Email',
    decision: 'REQUIRE_APPROVAL',
    status: 'PAUSED FOR HUMAN REVIEW',
    httpCode: '202 Accepted',
    tool: 'email_tool',
    action: 'send',
    resource: 'finance@company.com',
    policyRule: 'require-approval-company-email (priority 100)',
    adapterResult: 'SHA-256 payload locked (900s TTL); awaits approver sign-off',
    toolOutcomeTag: 'QUEUED',
    tone: 'warn',
  },
];

const TONE_BADGE = {
  allow:
    'border-[var(--landing-allow-border)] bg-[var(--landing-surface)] text-[var(--landing-allow-fg)]',
  deny:
    'border-[var(--landing-deny-border)] bg-[var(--landing-surface)] text-[var(--landing-deny-fg)]',
  warn:
    'border-[var(--landing-warn-border)] bg-[var(--landing-surface)] text-[var(--landing-warn-fg)]',
};

const TONE_ACCENT = {
  allow: 'bg-[var(--landing-allow-bg)]',
  deny: 'bg-[var(--landing-deny-bg)]',
  warn: 'bg-[var(--landing-warn-bg)]',
};

export function HeroBoundaryPreview() {
  const [selectedId, setSelectedId] = useState('allow');
  const tabRefs = useRef([]);
  const idPrefix = useId();
  const active = SCENARIOS.find((item) => item.id === selectedId) || SCENARIOS[0];
  const activeTabId = `${idPrefix}-tab-${active.id}`;
  const panelId = `${idPrefix}-panel`;

  const focusScenario = (nextIndex) => {
    const nextScenario = SCENARIOS[nextIndex];
    if (!nextScenario) return;
    setSelectedId(nextScenario.id);
    window.requestAnimationFrame(() => {
      tabRefs.current[nextIndex]?.focus();
    });
  };

  const handleKeyDown = (event, idx) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      focusScenario((idx + 1) % SCENARIOS.length);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusScenario((idx - 1 + SCENARIOS.length) % SCENARIOS.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusScenario(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusScenario(SCENARIOS.length - 1);
    }
  };

  const getToolStateTone = (toolName) => {
    if (active.tool !== toolName) return 'text-[var(--landing-ink-muted)]';
    if (active.tone === 'allow') return 'font-medium text-[var(--landing-ink)]';
    if (active.tone === 'deny') return 'text-[var(--landing-deny-fg)]';
    return 'text-[var(--landing-warn-fg)]';
  };

  return (
    <div
      className="landing-panel-shadow overflow-hidden rounded-panel border border-[var(--landing-border-strong)] bg-[var(--landing-surface)] transition-colors duration-150"
      aria-label="Interactive governance boundary preview"
    >
      {/* Top Bar + Scenario Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--landing-border)] bg-[var(--landing-elevated)] px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <span
            className="h-2 w-2 rounded-full bg-[var(--landing-blue-text)]"
            aria-hidden="true"
          />
          <span className="font-mono text-xs font-medium tracking-wide text-[var(--landing-ink-secondary)]">
            SAMPLE BOUNDARY TRACE
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            id={`${idPrefix}-scenario-label`}
            className="font-mono text-xs text-[var(--landing-ink-muted)]"
          >
            Scenario:
          </span>
          <div
            role="tablist"
            aria-labelledby={`${idPrefix}-scenario-label`}
            className="flex flex-wrap gap-1.5"
          >
            {SCENARIOS.map((item, idx) => {
              const isSelected = item.id === active.id;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  id={`${idPrefix}-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={panelId}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setSelectedId(item.id)}
                  onKeyDown={(e) => handleKeyDown(e, idx)}
                  className={`min-h-[34px] cursor-pointer rounded-control border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
                    isSelected
                      ? 'border-[var(--landing-blue)] bg-[var(--landing-blue)] text-white'
                      : 'border-[var(--landing-border-strong)] bg-[var(--landing-surface)] text-[var(--landing-ink-secondary)] hover:bg-[var(--landing-hover-tint)] hover:text-[var(--landing-ink)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Three-stage ledger flow: AI AGENT -> AXLY CHAPERONE -> CONTROLLED TOOLS */}
      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={activeTabId}
        className="divide-y divide-[var(--landing-border)] md:grid md:grid-cols-[1.18fr_1.16fr_1.06fr] md:divide-x md:divide-y-0"
      >
        {/* Stage 1: AI Agent */}
        <div className="flex min-w-0 flex-col justify-between bg-[var(--landing-surface)] p-3.5 sm:p-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--landing-blue-text)]">
                1. AI Agent
              </span>
              <Cpu className="h-3.5 w-3.5 text-[var(--landing-blue-text)]" aria-hidden="true" />
            </div>
            <p className="mt-2.5 font-mono text-xs text-[var(--landing-ink)] break-words">
              {active.tool}.{active.action}
            </p>
            <p className="mt-1 font-mono text-xs text-[var(--landing-ink-secondary)] break-words">
              {active.resource}
            </p>
          </div>
          <div className="mt-4 flex items-center gap-1.5 border-t border-[var(--landing-border)] pt-2.5 text-xs text-[var(--landing-ink-muted)]">
            <KeyRound
              className="h-3.5 w-3.5 shrink-0 text-[var(--landing-violet-text)]"
              aria-hidden="true"
            />
            <span>0 keys in prompt</span>
          </div>
        </div>

        {/* Stage 2: AXLY Chaperone Governance Layer */}
        <div className={`flex min-w-0 flex-col justify-between p-4 ${TONE_ACCENT[active.tone]}`}>
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--landing-ink)]">
                <ArrowRight
                  className="hidden h-3 w-3 text-[var(--landing-blue-text)] md:inline"
                  aria-hidden="true"
                />
                2. AXLY Chaperone
              </span>
              <Shield
                className="h-3.5 w-3.5 text-[var(--landing-violet-text)]"
                aria-hidden="true"
              />
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-control border px-2 py-0.5 font-mono text-xs font-semibold ${TONE_BADGE[active.tone]}`}
              >
                {active.tone === 'allow' && <ShieldCheck className="h-3 w-3" aria-hidden="true" />}
                {active.tone === 'deny' && <ShieldAlert className="h-3 w-3" aria-hidden="true" />}
                {active.tone === 'warn' && <Clock className="h-3 w-3" aria-hidden="true" />}
                {active.decision}
              </span>
              <span className="font-mono text-xs text-[var(--landing-ink-muted)]">
                {active.httpCode}
              </span>
            </div>

            <p className="mt-2.5 font-mono text-xs text-[var(--landing-ink-secondary)] break-words">
              {active.policyRule}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--landing-border)] pt-2.5 font-mono text-xs text-[var(--landing-ink-muted)]">
            <span>Out-of-band auth</span>
            <span className="text-[var(--landing-violet-text)]">SHA-256 chain</span>
          </div>
        </div>

        {/* Stage 3: Controlled Tools */}
        <div className="flex min-w-0 flex-col justify-between bg-[var(--landing-elevated)] p-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--landing-ink-secondary)]">
                <ArrowRight
                  className="hidden h-3 w-3 text-[var(--landing-ink-muted)] md:inline"
                  aria-hidden="true"
                />
                3. Controlled Tools
              </span>
              <Lock className="h-3.5 w-3.5 text-[var(--landing-ink-secondary)]" aria-hidden="true" />
            </div>

            <ul className="mt-2.5 space-y-1.5 text-xs">
              <li className={`flex items-center justify-between gap-2 ${getToolStateTone('file_tool')}`}>
                <span className="flex items-center gap-2">
                  <FileText
                    className={`h-3.5 w-3.5 shrink-0 ${
                      active.tool === 'file_tool'
                        ? 'text-[var(--landing-blue-text)]'
                        : 'text-[var(--landing-ink-muted)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="font-mono">file_tool</span>
                </span>
                {active.tool === 'file_tool' && (
                  <span className="font-mono text-xs uppercase">{active.toolOutcomeTag}</span>
                )}
              </li>
              <li className="flex items-center justify-between gap-2 text-[var(--landing-ink-muted)]">
                <span className="flex items-center gap-2">
                  <Database className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="font-mono">database_tool</span>
                </span>
              </li>
              <li className={`flex items-center justify-between gap-2 ${getToolStateTone('email_tool')}`}>
                <span className="flex items-center gap-2">
                  <Mail
                    className={`h-3.5 w-3.5 shrink-0 ${
                      active.tool === 'email_tool'
                        ? 'text-[var(--landing-violet-text)]'
                        : 'text-[var(--landing-ink-muted)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="font-mono">email_tool</span>
                  <span className="text-xs text-[var(--landing-ink-muted)]">(mock)</span>
                </span>
                {active.tool === 'email_tool' && (
                  <span className="font-mono text-xs uppercase">{active.toolOutcomeTag}</span>
                )}
              </li>
            </ul>
          </div>

          <div className="mt-4 flex items-center gap-1.5 border-t border-[var(--landing-border)] pt-2.5 font-mono text-xs text-[var(--landing-ink-secondary)]">
            {active.tone === 'allow' && (
              <CheckCircle2
                className="h-3.5 w-3.5 shrink-0 text-[var(--landing-allow-fg)]"
                aria-hidden="true"
              />
            )}
            {active.tone === 'deny' && (
              <ShieldAlert
                className="h-3.5 w-3.5 shrink-0 text-[var(--landing-deny-fg)]"
                aria-hidden="true"
              />
            )}
            {active.tone === 'warn' && (
              <Clock
                className="h-3.5 w-3.5 shrink-0 text-[var(--landing-warn-fg)]"
                aria-hidden="true"
              />
            )}
            <span>{active.status}</span>
          </div>
        </div>
      </div>

      {/* Outcome Line */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--landing-border)] bg-[var(--landing-inset)] px-4 py-2.5 text-xs sm:px-5">
        <span className="text-[var(--landing-ink-secondary)]">{active.adapterResult}</span>
        <span className="font-mono text-[var(--landing-blue-text)]">
          POST /api/v1/gateway/execute
        </span>
      </div>
    </div>
  );
}
