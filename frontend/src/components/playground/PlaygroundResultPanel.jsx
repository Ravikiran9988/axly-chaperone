import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Bot,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  GitCommit,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { useCorrelationTimelineQuery } from '../../hooks/useAuditEvents';
import { formatDateTime, shortenId } from '../../utils/formatters';
import { redactSecretString, redactSensitivePayload } from '../../utils/redaction';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/Card';
import { CopyButton } from '../ui/CopyButton';
import { EmptyState } from '../ui/EmptyState';
import { ErrorState } from '../ui/ErrorState';
import { Skeleton } from '../ui/Skeleton';
import { StatusBadge } from '../ui/StatusBadge';
import { PlaygroundApprovalCard } from './PlaygroundApprovalCard';

const STAGE_LABELS = {
  authentication: 'Authentication Gate',
  gateway_evaluate: 'Gateway Policy Evaluation',
  gateway_execute: 'Gateway Execution Check',
  policy_evaluation: 'Policy Evaluation',
  approval_requested: 'Human Approval Requested',
  approval_approved: 'Human Approval Granted',
  approval_rejected: 'Human Approval Rejected',
  approval_expired: 'Approval Expired',
  execution_started: 'Tool Execution Dispatched',
  execution_completed: 'Tool Execution Completed',
  execution_failed: 'Tool Execution Failed',
  verification_completed: 'Independent Verification',
};

function mapAuditStatusLabel(ev) {
  if (ev.event_type === 'verification_completed') return String(ev.verification_status || '').toUpperCase();
  if (ev.event_type === 'approval_requested') return 'PENDING';
  if (ev.event_type === 'approval_approved') return 'APPROVED';
  if (ev.event_type === 'approval_rejected') return 'REJECTED';
  if (ev.event_type === 'approval_expired') return 'EXPIRED';
  if (ev.event_type === 'policy_evaluation' || ev.event_type === 'gateway_evaluate') {
    return String(ev.decision || '').toUpperCase();
  }
  return String(ev.execution_status || '').toUpperCase();
}

export function PlaygroundResultPanel({
  activeRun,
  pendingSubmission,
  error,
  onRetry,
}) {
  const [expandedAudit, setExpandedAudit] = useState(false);

  const approvalToolCall = useMemo(
    () => (activeRun?.tool_calls || []).find((tc) => Boolean(tc.approval_id)) || null,
    [activeRun]
  );

  const liveApprovalTimelineQuery = useCorrelationTimelineQuery(approvalToolCall?.correlation_id);

  // Merge initial lifecycle events with any newer persisted post-approval audit events
  const mergedLifecycle = useMemo(() => {
    const baseEvents = activeRun?.lifecycle_events || [];
    const liveAuditItems = liveApprovalTimelineQuery.data?.items || [];
    if (liveAuditItems.length === 0) return baseEvents;

    const existingIds = new Set(baseEvents.map((ev) => String(ev.id)));
    const newAuditLifecycle = liveAuditItems
      .filter((ev) => !existingIds.has(String(ev.id)))
      .map((ev) => ({
        id: String(ev.id),
        stage: ev.event_type,
        label: STAGE_LABELS[ev.event_type] || ev.event_type,
        status: mapAuditStatusLabel(ev),
        decision: ev.decision ? String(ev.decision).toUpperCase() : null,
        execution_status: ev.execution_status ? String(ev.execution_status).toUpperCase() : null,
        verification_status: ev.verification_status
          ? String(ev.verification_status).toUpperCase()
          : null,
        message: redactSecretString(ev.reason || ''),
        timestamp: ev.created_at,
        correlation_id: ev.correlation_id,
        tool_name: ev.tool_name,
        action: ev.action,
        resource: ev.resource,
        policy_id: ev.policy_id,
        policy_name: null,
        approval_id: ev.approval_id,
        chain_seq: ev.chain_seq,
        record_hash: ev.record_hash,
      }));

    if (newAuditLifecycle.length === 0) return baseEvents;
    const withoutFinal = baseEvents.filter((ev) => ev.stage !== 'final_result');
    const finalEvent = baseEvents.find((ev) => ev.stage === 'final_result');
    const combined = [...withoutFinal, ...newAuditLifecycle];
    if (finalEvent) combined.push(finalEvent);
    return combined;
  }, [activeRun, liveApprovalTimelineQuery.data]);

  const mergedAuditEvents = useMemo(() => {
    const base = activeRun?.audit_events || [];
    const live = liveApprovalTimelineQuery.data?.items || [];
    if (live.length === 0) return base;
    const seen = new Set(base.map((ev) => ev.id));
    return [...base, ...live.filter((ev) => !seen.has(ev.id))];
  }, [activeRun, liveApprovalTimelineQuery.data]);

  if (pendingSubmission) {
    return (
      <Card className="min-w-0">
        <CardHeader>
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-accent-text" aria-hidden="true" />
              <span>Executing Through Chaperone Gateway</span>
            </CardTitle>
            <CardDescription>
              Waiting for real Groq model reasoning, MCP tool routing, policy checks, and audit persistence.
            </CardDescription>
          </div>
          <StatusBadge value="started" labelOverride="RUNNING" />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 rounded-panel border border-hairline bg-inset p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-ink">
                1. User prompt received locally — waiting on gateway response
              </span>
              <span className="font-mono text-ink-secondary">
                Agent: {pendingSubmission.agentName}
              </span>
            </div>
            <p className="text-ink-secondary">{pendingSubmission.prompt}</p>
          </div>
          <div className="space-y-2.5" aria-busy="true">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <ErrorState
        title="Playground execution failed"
        error={error}
        onRetry={onRetry}
      />
    );
  }

  if (!activeRun) {
    return (
      <Card className="min-w-0">
        <CardContent>
          <EmptyState
            icon={Terminal}
            title="Ready for Live Agent Execution"
            description="Select an active agent, enter a natural-language prompt or choose a security scenario on the left, and observe real MCP tool calls, deterministic policy decisions, approvals, and independent verification."
          />
        </CardContent>
      </Card>
    );
  }

  const toolCalls = activeRun.tool_calls || [];
  const approvalToolCalls = toolCalls.filter((tc) => Boolean(tc.approval_id));

  return (
    <div className="space-y-4 min-w-0">
      {/* Execution Summary */}
      <Card className="min-w-0">
        <CardHeader>
          <div className="min-w-0 space-y-1">
            <CardTitle className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-accent-text shrink-0" aria-hidden="true" />
              <span>Execution Result</span>
            </CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                Agent: <strong className="text-ink">{activeRun.agent?.name}</strong>
              </span>
              <span>
                Model: <strong className="font-mono text-ink">{activeRun.model}</strong>
              </span>
              <span>
                Provider: <strong className="text-ink">{activeRun.provider}</strong>
              </span>
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeRun.overall_decision && <StatusBadge value={activeRun.overall_decision} />}
            <StatusBadge
              value={activeRun.overall_status === 'NO_TOOL_CALLS' ? 'not_executed' : activeRun.overall_status}
              labelOverride={
                activeRun.overall_status === 'NO_TOOL_CALLS'
                  ? 'NO TOOL CALLS'
                  : activeRun.overall_status
              }
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-4 text-xs">
          <div className="grid gap-3 rounded-panel border border-hairline bg-inset p-3.5 sm:grid-cols-2">
            <div className="min-w-0 sm:col-span-2">
              <span className="text-ink-secondary">Original User Prompt</span>
              <p className="mt-1 whitespace-pre-wrap text-sm text-ink">
                {redactSecretString(activeRun.prompt)}
              </p>
            </div>
            <div className="min-w-0">
              <span className="text-ink-secondary">Gateway Correlation ID</span>
              <div className="mt-1 flex items-center justify-between gap-2 rounded-control border border-hairline bg-surface px-2.5 py-1.5">
                <code className="min-w-0 truncate font-mono text-xs text-ink" title={activeRun.correlation_id}>
                  {activeRun.correlation_id}
                </code>
                <CopyButton value={activeRun.correlation_id} iconOnly label="correlation ID" />
              </div>
            </div>
            <div className="min-w-0">
              <span className="text-ink-secondary">Playground Run &amp; Tool Count</span>
              <p className="mt-1.5 font-mono text-xs text-ink">
                {activeRun.run_id} · {toolCalls.length} tool call(s)
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="font-semibold text-ink">Agent Final Response</span>
            <div className="rounded-panel border border-hairline bg-surface p-3.5 text-sm leading-relaxed text-ink">
              {activeRun.final_response
                ? redactSecretString(activeRun.final_response)
                : 'Model completed without returning text content.'}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Human Approval Integration (if any tool triggered REQUIRE_APPROVAL) */}
      {approvalToolCalls.map((tc) => (
        <PlaygroundApprovalCard
          key={tc.approval_id}
          toolCall={tc}
          agent={activeRun.agent}
          onApprovalUpdated={() => liveApprovalTimelineQuery.refetch()}
        />
      ))}

      {/* Tool Calls & Policy Decisions */}
      <Card className="min-w-0">
        <CardHeader>
          <div className="min-w-0">
            <CardTitle>Tool Calls &amp; Policy Decisions</CardTitle>
            <CardDescription>
              Deterministic MCP gateway evaluations, matched policies, outputs, and independent verification
            </CardDescription>
          </div>
          <span className="font-mono text-xs text-ink-secondary tabular-nums">
            {toolCalls.length} call(s)
          </span>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          {toolCalls.length === 0 ? (
            <p className="rounded-panel border border-hairline bg-inset px-4 py-3 text-ink-secondary">
              The model answered without invoking any MCP tool. No tool adapter or policy gate was triggered.
            </p>
          ) : (
            toolCalls.map((tc) => (
              <div
                key={`${tc.tool_call_id}-${tc.index}`}
                className="space-y-3 rounded-panel border border-hairline bg-inset p-3.5 min-w-0"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-semibold text-ink">
                      <span>
                        #{tc.index + 1} {tc.tool_name}.{tc.action || '?'}
                      </span>
                      <span className="text-ink-secondary">→</span>
                      <span className="break-all text-accent-text">{tc.resource || '—'}</span>
                    </div>
                    <p className="text-xs text-ink-secondary">{redactSecretString(tc.message)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {tc.decision && <StatusBadge value={tc.decision} />}
                    <StatusBadge value={tc.execution_status} />
                    {tc.verification?.status && <StatusBadge value={tc.verification.status} />}
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="min-w-0">
                    <span className="text-ink-secondary">Matched Policy</span>
                    <p className="mt-0.5 truncate font-medium text-ink">
                      {tc.matched_policy
                        ? `${tc.matched_policy.name} (priority ${tc.matched_policy.priority}, v${tc.matched_policy.version})`
                        : tc.decision === 'DENY'
                          ? 'Default DENY (no matching permission policy)'
                          : '—'}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <span className="text-ink-secondary">Verification</span>
                    <p className="mt-0.5 truncate text-ink">
                      {tc.verification
                        ? `${tc.verification.status} (${tc.verification.method})`
                        : tc.execution_status === 'PENDING'
                          ? 'Pending human approval'
                          : tc.execution_status === 'BLOCKED'
                            ? 'Blocked before adapter dispatch'
                            : 'N/A'}
                    </p>
                  </div>
                </div>

                {tc.verification?.message && (
                  <p className="rounded-control border border-hairline bg-surface px-2.5 py-1.5 text-xs text-ink-secondary">
                    <strong className="text-ink">Verification check:</strong>{' '}
                    {redactSecretString(tc.verification.message)}
                  </p>
                )}

                <details className="rounded-control border border-hairline bg-surface px-3 py-2">
                  <summary className="cursor-pointer font-medium text-ink">
                    Technical Details (Arguments, Output, Audit Reference)
                  </summary>
                  <div className="mt-2.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                      <span className="font-mono">
                        CID: <span className="text-ink">{tc.correlation_id}</span>
                      </span>
                      <Link
                        to={`/audit-logs?correlation_id=${encodeURIComponent(tc.correlation_id)}`}
                        className="inline-flex items-center gap-1 font-medium text-accent-text hover:underline"
                      >
                        Inspect in Audit Logs
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </div>

                    <div>
                      <span className="text-ink-secondary">Arguments Sent Over MCP</span>
                      <pre className="mt-1 overflow-auto rounded-control border border-hairline bg-inset p-2.5 font-mono text-xs text-ink">
                        {JSON.stringify(redactSensitivePayload(tc.arguments || {}), null, 2)}
                      </pre>
                    </div>

                    {tc.output && (
                      <div>
                        <span className="text-ink-secondary">Sanitized Adapter Output</span>
                        <pre className="mt-1 overflow-auto rounded-control border border-hairline bg-inset p-2.5 font-mono text-xs text-ink">
                          {JSON.stringify(redactSensitivePayload(tc.output), null, 2)}
                        </pre>
                      </div>
                    )}

                    {tc.verification && (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <span className="text-ink-secondary">Expected State</span>
                          <pre className="mt-1 overflow-auto rounded-control border border-hairline bg-inset p-2.5 font-mono text-xs text-ink">
                            {JSON.stringify(
                              redactSensitivePayload(tc.verification.expected_outcome || {}),
                              null,
                              2
                            )}
                          </pre>
                        </div>
                        <div>
                          <span className="text-ink-secondary">Observed State</span>
                          <pre className="mt-1 overflow-auto rounded-control border border-hairline bg-inset p-2.5 font-mono text-xs text-ink">
                            {JSON.stringify(
                              redactSensitivePayload(tc.verification.observed_outcome || {}),
                              null,
                              2
                            )}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                </details>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Real Execution Lifecycle Timeline */}
      <Card className="min-w-0">
        <CardHeader>
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-accent-text shrink-0" aria-hidden="true" />
              <span>Execution Lifecycle &amp; Audit Ledger</span>
            </CardTitle>
            <CardDescription>
              Chronological events strictly backed by runtime timestamps and chained PostgreSQL audit records
            </CardDescription>
          </div>
          <span className="font-mono text-xs text-ink-secondary tabular-nums">
            {mergedLifecycle.length} step(s)
          </span>
        </CardHeader>

        <CardContent className="space-y-4 text-xs">
          <ol className="relative space-y-3 border-l border-strong pl-5">
            {mergedLifecycle.map((step, idx) => (
              <li key={`${step.id}-${idx}`} className="relative min-w-0">
                <span className="absolute -left-[27px] top-2.5 flex h-4 w-4 items-center justify-center rounded-full border border-strong bg-surface text-accent-text">
                  <GitCommit className="h-3 w-3" aria-hidden="true" />
                </span>
                <div className="rounded-panel border border-hairline bg-inset p-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-semibold text-ink">
                        {idx + 1}. {step.label}
                      </span>
                      <StatusBadge value={step.status} />
                      {step.chain_seq != null && (
                        <span className="rounded-control border border-hairline bg-surface px-1.5 py-0.5 font-mono text-xs text-ink-secondary">
                          seq #{step.chain_seq}
                        </span>
                      )}
                    </div>
                    <span className="flex items-center gap-1 whitespace-nowrap font-mono text-xs tabular-nums text-ink-secondary">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {formatDateTime(step.timestamp)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-ink">{redactSecretString(step.message)}</p>
                  {(step.policy_name || step.correlation_id || step.record_hash) && (
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-ink-secondary">
                      {step.policy_name && <span>policy={step.policy_name}</span>}
                      {step.correlation_id && <span>cid={shortenId(step.correlation_id)}</span>}
                      {step.record_hash && (
                        <span title={step.record_hash}>
                          sha={shortenId(step.record_hash, 6, 4)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>

          {/* Expandable Persisted Audit Event References */}
          <div className="border-t border-hairline pt-3">
            <button
              type="button"
              onClick={() => setExpandedAudit((prev) => !prev)}
              aria-expanded={expandedAudit}
              className="flex w-full items-center justify-between rounded-control border border-hairline bg-inset px-3 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-hovertint"
            >
              <span>Audit Event References ({mergedAuditEvents.length} persisted record(s))</span>
              {expandedAudit ? (
                <ChevronDown className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
              )}
            </button>

            {expandedAudit && (
              <div className="mt-2.5 space-y-2">
                {mergedAuditEvents.length === 0 ? (
                  <p className="px-1 text-xs text-ink-secondary">
                    No persisted gateway audit events were emitted during this run.
                  </p>
                ) : (
                  mergedAuditEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-hairline bg-surface px-3 py-2 font-mono text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-ink">
                          {ev.chain_seq != null ? `#${ev.chain_seq} · ` : ''}
                          {ev.event_type} · {ev.tool_name}.{ev.action}
                        </div>
                        <div className="truncate text-ink-secondary">
                          id={ev.id} · cid={ev.correlation_id}
                        </div>
                      </div>
                      <Link
                        to={`/audit-logs?correlation_id=${encodeURIComponent(ev.correlation_id)}`}
                        className="text-accent-text hover:underline"
                      >
                        Audit Log →
                      </Link>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
