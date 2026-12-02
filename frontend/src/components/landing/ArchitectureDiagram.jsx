import { useState } from 'react';
import {
  ArrowRight,
  Cpu,
  Database,
  FileCode2,
  FolderLock,
  GitBranch,
  KeyRound,
  Link2,
  Mail,
  ScanEye,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Workflow,
} from 'lucide-react';

const FLOW_MODES = [
  {
    id: 'all',
    label: 'Full Architecture',
    caption: 'Complete request, approval, verification, and hash-chained audit topology.',
  },
  {
    id: 'allow',
    label: 'ALLOW Path',
    caption: 'Authenticated request -> Policy ALLOW -> Controlled Adapter -> Verification -> Audit.',
  },
  {
    id: 'approval',
    label: 'Approval Path',
    caption: 'Policy REQUIRE_APPROVAL -> Human Review -> Single-Execution Dispatch -> Verification.',
  },
  {
    id: 'deny',
    label: 'DENY Fast-Fail',
    caption: 'Policy EXPLICIT_DENY or DEFAULT_DENY stops before dispatcher; sealed in Audit.',
  },
];

function ArchNode({ icon: Icon, title, subtitle, badge, active, accent = 'blue' }) {
  const accentRing =
    accent === 'violet'
      ? 'border-[var(--landing-violet-border)] bg-[var(--landing-violet-soft)]'
      : accent === 'green'
        ? 'border-[var(--landing-allow-border)] bg-[var(--landing-allow-bg)]'
        : accent === 'amber'
          ? 'border-[var(--landing-warn-border)] bg-[var(--landing-warn-bg)]'
          : accent === 'red'
            ? 'border-[var(--landing-deny-border)] bg-[var(--landing-deny-bg)]'
            : 'border-[var(--landing-blue-border)] bg-[var(--landing-elevated)]';

  const iconTone = !active
    ? 'text-[var(--landing-ink-muted)]'
    : accent === 'violet'
      ? 'text-[var(--landing-violet-text)]'
      : accent === 'green'
        ? 'text-[var(--landing-allow-fg)]'
        : accent === 'amber'
          ? 'text-[var(--landing-warn-fg)]'
          : accent === 'red'
            ? 'text-[var(--landing-deny-fg)]'
            : 'text-[var(--landing-blue-text)]';

  return (
    <div
      className={`landing-panel-shadow min-w-0 rounded-panel border p-4 transition-colors duration-200 ${
        active
          ? accentRing
          : 'border-dashed border-[var(--landing-border-strong)] bg-[var(--landing-bypassed-bg)]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon className={`h-4 w-4 shrink-0 ${iconTone}`} aria-hidden="true" />
          <span
            className={`text-xs font-semibold ${
              active ? 'text-[var(--landing-ink)]' : 'text-[var(--landing-ink-muted)]'
            }`}
          >
            {title}
          </span>
        </div>
        {!active ? (
          <span className="shrink-0 font-mono text-xs uppercase text-[var(--landing-ink-muted)]">
            BYPASSED
          </span>
        ) : (
          badge && (
            <span className="shrink-0 font-mono text-xs text-[var(--landing-ink-secondary)]">
              {badge}
            </span>
          )
        )}
      </div>
      <p
        className={`mt-2 text-xs leading-relaxed ${
          active ? 'text-[var(--landing-ink-secondary)]' : 'text-[var(--landing-ink-muted)]'
        }`}
      >
        {subtitle}
      </p>
    </div>
  );
}

export function ArchitectureDiagram() {
  const [flowMode, setFlowMode] = useState('all');
  const activeMeta = FLOW_MODES.find((m) => m.id === flowMode) || FLOW_MODES[0];

  const isActive = (groups) => flowMode === 'all' || groups.includes(flowMode);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--landing-border)] pb-4">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--landing-blue-text)]">
            OUT-OF-MODEL ENFORCEMENT TOPOLOGY
          </p>
          <p aria-live="polite" className="mt-1 text-xs text-[var(--landing-ink-secondary)]">
            {activeMeta.caption}
          </p>
        </div>

        <div
          role="group"
          aria-label="Highlight execution flow path"
          className="flex flex-wrap gap-1.5"
        >
          {FLOW_MODES.map((mode) => {
            const selected = mode.id === flowMode;
            return (
              <button
                key={mode.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setFlowMode(mode.id)}
                className={`min-h-[36px] rounded-control border px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  selected
                    ? 'border-[var(--landing-blue)] bg-[var(--landing-blue)] text-white'
                    : 'border-[var(--landing-border)] bg-[var(--landing-surface)] text-[var(--landing-ink-secondary)] hover:border-[var(--landing-border-strong)] hover:text-[var(--landing-ink)]'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 1: Client -> Ingress -> Auth -> Policy Engine */}
      <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] md:items-stretch">
        <ArchNode
          icon={Cpu}
          title="AI Agent / MCP Client"
          subtitle="Untrusted LLM tool caller with zero embedded keys"
          active={isActive(['allow', 'approval', 'deny'])}
        />
        <div className="flex items-center justify-center text-[var(--landing-blue-text)]">
          <ArrowRight className="h-4 w-4 rotate-90 md:rotate-0" aria-hidden="true" />
        </div>
        <ArchNode
          icon={FileCode2}
          title="REST & MCP Ingress"
          subtitle="POST /gateway/{evaluate,execute} & ChaperoneMCPServer"
          badge="FastAPI"
          active={isActive(['allow', 'approval', 'deny'])}
        />
        <div className="flex items-center justify-center text-[var(--landing-blue-text)]">
          <ArrowRight className="h-4 w-4 rotate-90 md:rotate-0" aria-hidden="true" />
        </div>
        <ArchNode
          icon={KeyRound}
          title="Agent Authentication"
          subtitle="PBKDF2-HMAC-SHA256 (200k) & out-of-band MCP binding"
          accent="violet"
          active={isActive(['allow', 'approval', 'deny'])}
        />
        <div className="flex items-center justify-center text-[var(--landing-blue-text)]">
          <ArrowRight className="h-4 w-4 rotate-90 md:rotate-0" aria-hidden="true" />
        </div>
        <ArchNode
          icon={ShieldCheck}
          title="Deterministic Policy Engine"
          subtitle="EXPLICIT_DENY > REQUIRE_APPROVAL > ALLOW > DEFAULT_DENY"
          accent={flowMode === 'deny' ? 'red' : 'blue'}
          active={isActive(['allow', 'approval', 'deny'])}
        />
      </div>

      {/* Explicit Decision Branching Strip */}
      <div className="grid gap-2 py-1 text-xs md:grid-cols-3">
        <div
          className={`flex items-center gap-2 font-mono ${
            isActive(['approval'])
              ? 'font-medium text-[var(--landing-warn-fg)]'
              : 'text-[var(--landing-ink-muted)] line-through decoration-[var(--landing-border-strong)]'
          }`}
        >
          <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>REQUIRE_APPROVAL -&gt; Human Approval</span>
        </div>
        <div
          className={`flex items-center gap-2 font-mono ${
            isActive(['allow'])
              ? 'font-medium text-[var(--landing-blue-text)]'
              : 'text-[var(--landing-ink-muted)] line-through decoration-[var(--landing-border-strong)]'
          }`}
        >
          <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>ALLOW -&gt; Execution Dispatcher</span>
        </div>
        <div
          className={`flex items-center gap-2 font-mono ${
            flowMode === 'deny' || flowMode === 'all'
              ? 'font-medium text-[var(--landing-deny-fg)]'
              : 'text-[var(--landing-ink-muted)] line-through decoration-[var(--landing-border-strong)]'
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>EXPLICIT_DENY -&gt; Skip Execution -&gt; Audit</span>
        </div>
      </div>

      {/* Row 2: Human Approval | Execution Dispatcher -> Controlled Adapters */}
      <div className="grid gap-3 lg:grid-cols-12 lg:items-stretch">
        <div className="lg:col-span-4">
          <ArchNode
            icon={UserCheck}
            title="Human Approval"
            subtitle="SHA-256 payload lock, 900s TTL, server-verified reviewer RBAC, atomic single-claim"
            badge="202 PENDING"
            accent="amber"
            active={isActive(['approval'])}
          />
        </div>

        <div
          className={`flex items-center justify-center lg:col-span-1 ${
            isActive(['approval']) ? 'text-[var(--landing-warn-fg)]' : 'text-[var(--landing-ink-muted)] opacity-35'
          }`}
        >
          <ArrowRight className="h-4 w-4 rotate-90 lg:rotate-0" aria-hidden="true" />
        </div>

        <div className="lg:col-span-3">
          <ArchNode
            icon={Workflow}
            title="Execution Dispatcher"
            subtitle="Bounded timeout execution & argument schema validation"
            accent="blue"
            active={isActive(['allow', 'approval'])}
          />
        </div>

        <div className="flex items-center justify-center text-[var(--landing-ink-muted)] lg:col-span-1">
          <ArrowRight className="h-4 w-4 rotate-90 lg:rotate-0" aria-hidden="true" />
        </div>

        <div className="lg:col-span-3">
          <div
            className={`landing-panel-shadow h-full rounded-panel border p-4 transition-colors duration-200 ${
              isActive(['allow', 'approval'])
                ? 'border-[var(--landing-blue-border)] bg-[var(--landing-elevated)]'
                : 'border-dashed border-[var(--landing-border-strong)] bg-[var(--landing-bypassed-bg)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs font-semibold ${
                  isActive(['allow', 'approval'])
                    ? 'text-[var(--landing-ink)]'
                    : 'text-[var(--landing-ink-muted)]'
                }`}
              >
                Controlled Adapters
              </span>
              <span
                className={`font-mono text-xs ${
                  isActive(['allow', 'approval'])
                    ? 'text-[var(--landing-violet-text)]'
                    : 'text-[var(--landing-ink-muted)]'
                }`}
              >
                {isActive(['allow', 'approval']) ? '3 tools' : 'BYPASSED'}
              </span>
            </div>
            <ul
              className={`mt-2.5 space-y-1.5 text-xs ${
                isActive(['allow', 'approval'])
                  ? 'text-[var(--landing-ink-secondary)]'
                  : 'text-[var(--landing-ink-muted)]'
              }`}
            >
              <li className="flex items-center gap-2">
                <FolderLock
                  className="h-3.5 w-3.5 shrink-0 text-[var(--landing-blue-text)]"
                  aria-hidden="true"
                />
                <span>Filesystem (POSIX/Win32 no-follow)</span>
              </li>
              <li className="flex items-center gap-2">
                <Database
                  className="h-3.5 w-3.5 shrink-0 text-[var(--landing-blue-text)]"
                  aria-hidden="true"
                />
                <span>Database (allowlisted demo tables)</span>
              </li>
              <li className="flex items-center gap-2">
                <Mail
                  className="h-3.5 w-3.5 shrink-0 text-[var(--landing-violet-text)]"
                  aria-hidden="true"
                />
                <span>Mock Email (local simulation only)</span>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Post-execution & fast-fail routing strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 py-1 font-mono text-xs text-[var(--landing-ink-muted)]">
        <span>
          {flowMode === 'deny'
            ? 'Direct fast-fail: Policy DENY decision writes immediately to Audit Chain'
            : 'Post-execution: Independent Verification checks side effects before Audit sealing'}
        </span>
      </div>

      {/* Row 3: Independent Verification -> PostgreSQL Hash-Chained Audit */}
      <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr] md:items-stretch">
        <ArchNode
          icon={ScanEye}
          title="Independent Verification"
          subtitle="Cross-checks file SHA-256 hashes, directory listings, DB mutations, and mock email state"
          badge="VERIFIED / FAILED"
          accent="green"
          active={isActive(['allow', 'approval'])}
        />
        <div className="flex items-center justify-center text-[var(--landing-blue-text)]">
          <ArrowRight className="h-4 w-4 rotate-90 md:rotate-0" aria-hidden="true" />
        </div>
        <ArchNode
          icon={Link2}
          title="PostgreSQL Hash-Chained Audit"
          subtitle="Sequential chain_seq, previous_hash, canonical SHA-256 record_hash & append-only triggers"
          badge="PostgreSQL 16"
          accent="violet"
          active={isActive(['allow', 'approval', 'deny'])}
        />
      </div>
    </div>
  );
}
