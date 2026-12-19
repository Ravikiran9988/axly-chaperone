import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Clock, FileText, GitCommit, Search, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAuditEventsQuery, useCorrelationTimelineQuery } from '../hooks/useAuditEvents';
import { useAgentsQuery } from '../hooks/useAgents';
import { useToolsQuery } from '../hooks/useTools';
import { verifyAuditIntegrity } from '../services/audit';
import { Badge } from '../components/ui/Badge';
import { formatDateTime, formatShortTime, shortenId } from '../utils/formatters';
import { redactSensitivePayload } from '../utils/redaction';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Pagination } from '../components/ui/Pagination';
import { Drawer } from '../components/ui/Drawer';
import { CopyButton } from '../components/ui/CopyButton';
import { ErrorState } from '../components/ui/ErrorState';
import { Skeleton } from '../components/ui/Skeleton';
import { DataTable } from '../components/tables/DataTable';

const STAGE_LABELS = {
  authentication: 'Authentication Gate',
  gateway_evaluate: 'Gateway Policy Evaluation',
  gateway_execute: 'Gateway Execution Check',
  policy_evaluation: 'Policy Decision',
  approval_requested: 'Human Approval Requested',
  approval_approved: 'Human Approval Granted',
  approval_rejected: 'Human Approval Rejected',
  approval_expired: 'Approval Expired',
  execution_started: 'Execution Dispatched',
  execution_completed: 'Execution Completed',
  execution_failed: 'Execution Failed',
  verification_completed: 'Independent Verification',
  admin_user_created: 'Admin Account Created',
  admin_user_updated: 'Admin Account Updated',
  admin_user_deleted: 'Admin Account Deleted',
  admin_session_revoked: 'Admin Session Revoked',
  security_settings_updated: 'Security Settings Updated',
  evaluation_run_started: 'Security Evaluation Started',
  evaluation_run_completed: 'Security Evaluation Completed',
};

export function AuditLogs() {
  const { hasPermission, isNormalAdmin } = useAuth();
  const canVerifyIntegrity = hasPermission('audit:integrity:verify');
  const [searchParams, setSearchParams] = useSearchParams();
  const [integrityResult, setIntegrityResult] = useState(null);
  const [integrityChecking, setIntegrityChecking] = useState(false);

  const [correlationFilter, setCorrelationFilter] = useState(
    searchParams.get('correlation_id') || ''
  );
  const [agentFilter, setAgentFilter] = useState(searchParams.get('agent_id') || '');
  const [toolFilter, setToolFilter] = useState(searchParams.get('tool_name') || '');
  const [decisionFilter, setDecisionFilter] = useState(searchParams.get('decision') || '');
  const [eventTypeFilter, setEventTypeFilter] = useState(searchParams.get('event_type') || '');
  const [order, setOrder] = useState('desc');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const [timelineCid, setTimelineCid] = useState(searchParams.get('correlation_id') || null);
  const [inspectEvent, setInspectEvent] = useState(null);

  useEffect(() => {
    const cid = searchParams.get('correlation_id');
    if (cid) {
      setCorrelationFilter(cid);
      setTimelineCid(cid);
    }
  }, [searchParams]);

  const auditQuery = useAuditEventsQuery({
    page,
    page_size: pageSize,
    correlation_id: correlationFilter.trim() || undefined,
    agent_id: agentFilter || undefined,
    tool_name: toolFilter || undefined,
    decision: decisionFilter || undefined,
    event_type: eventTypeFilter || undefined,
    order,
  });

  const timelineQuery = useCorrelationTimelineQuery(timelineCid);
  const agentsQuery = useAgentsQuery({ page: 1, page_size: 100, include_archived: true });
  const toolsQuery = useToolsQuery({ page: 1, page_size: 100 });
  const agentMap = useMemo(
    () => new Map((agentsQuery.data?.items || []).map((a) => [a.id, a])),
    [agentsQuery.data]
  );

  const filteredRows = useMemo(() => {
    const rows = auditQuery.data?.items || [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (ev) =>
        ev.resource.toLowerCase().includes(q) ||
        ev.action.toLowerCase().includes(q) ||
        ev.tool_name.toLowerCase().includes(q) ||
        ev.reason.toLowerCase().includes(q) ||
        ev.correlation_id.toLowerCase().includes(q) ||
        ev.event_type.toLowerCase().includes(q)
    );
  }, [auditQuery.data, searchTerm]);

  const handleCloseTimeline = () => {
    const hadUrlCid = searchParams.has('correlation_id');
    setTimelineCid(null);
    if (hadUrlCid) {
      if (correlationFilter === searchParams.get('correlation_id')) {
        setCorrelationFilter('');
      }
      const next = new URLSearchParams(searchParams);
      next.delete('correlation_id');
      setSearchParams(next);
    }
  };

  const hasActiveFilters = Boolean(
    correlationFilter || agentFilter || toolFilter || decisionFilter || eventTypeFilter || searchTerm
  );

  const clearAllFilters = () => {
    setCorrelationFilter('');
    setAgentFilter('');
    setToolFilter('');
    setDecisionFilter('');
    setEventTypeFilter('');
    setSearchTerm('');
    setPage(1);
    if (searchParams.toString()) {
      setSearchParams({});
    }
  };

  const columns = [
    {
      key: 'created_at',
      header: 'Seq / Time',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (ev) => (
        <div className="space-y-0.5 whitespace-nowrap tabular-nums">
          <div className="text-xs font-medium text-ink" title={formatDateTime(ev.created_at)}>
            {ev.chain_seq != null ? (
              <span className="font-mono text-ink-secondary">#{ev.chain_seq} · </span>
            ) : null}
            {formatShortTime(ev.created_at)}
          </div>
          {ev.record_hash && (
            <div className="font-mono text-xs text-ink-muted" title={ev.record_hash}>
              sha:{shortenId(ev.record_hash, 6, 4)}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'correlation_id',
      header: 'Event · Correlation',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (ev) => (
        <div className="max-w-[168px] space-y-0.5">
          <div className="truncate text-xs font-medium text-ink" title={STAGE_LABELS[ev.event_type] || ev.event_type}>
            {STAGE_LABELS[ev.event_type] || ev.event_type}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setTimelineCid(ev.correlation_id);
            }}
            className="font-mono text-xs font-medium text-accent-text hover:underline"
            title={`View timeline for ${ev.correlation_id}`}
          >
            {shortenId(ev.correlation_id)}
          </button>
        </div>
      ),
    },
    {
      key: 'target',
      header: 'Agent · Target',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (ev) => {
        const ag = ev.agent_id ? agentMap.get(ev.agent_id) : null;
        const actorLabel = !ev.agent_id ? 'Anonymous' : ag?.name || shortenId(ev.agent_id);
        return (
          <div className="max-w-[200px] space-y-0.5">
            <div className="truncate text-xs font-semibold text-ink">{actorLabel}</div>
            <div className="truncate font-mono text-xs">
              <span className="font-medium text-ink">{ev.tool_name}</span>
              <span className="text-ink-muted">.</span>
              <span className="text-accent-text">{ev.action}</span>
            </div>
            <span className="block truncate font-mono text-xs text-ink-secondary" title={ev.resource}>
              {ev.resource}
            </span>
          </div>
        );
      },
    },
    {
      key: 'decision',
      header: 'Decision',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (ev) => <StatusBadge value={ev.decision} />,
    },
    {
      key: 'execution_verification',
      header: 'Execution / Verification',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (ev) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge value={ev.execution_status} />
          <StatusBadge value={ev.verification_status} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-secondary">
          {isNormalAdmin
            ? 'Scoped operational audit trail. System-wide RBAC and evaluation records require Super Admin privileges.'
            : 'Append-only immutable audit trail. Click any Correlation ID to inspect the exact recorded chronological execution lifecycle.'}
        </p>
        {canVerifyIntegrity && (
          <div className="flex flex-wrap items-center gap-2">
            {integrityResult && (
              <Badge tone={integrityResult.intact ? 'success' : 'danger'}>
                {integrityResult.intact
                  ? `Chain Verified (${integrityResult.checked} checked)`
                  : `Tampered Detected (${integrityResult.tampered})`}
              </Badge>
            )}
            <Button
              variant="outline"
              size="sm"
              isLoading={integrityChecking}
              onClick={async () => {
                setIntegrityChecking(true);
                try {
                  const res = await verifyAuditIntegrity();
                  setIntegrityResult(res);
                } finally {
                  setIntegrityChecking(false);
                }
              }}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Verify Chain Integrity
            </Button>
          </div>
        )}
      </div>

      <Card className="min-w-0">
        <div className="space-y-3 border-b border-hairline bg-rail/40 p-4">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter page text..."
                aria-label="Search audit events"
                className="h-8 w-full rounded-control border border-strong bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
              />
            </div>

            <input
              type="text"
              value={correlationFilter}
              onChange={(e) => {
                setCorrelationFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Correlation ID..."
              aria-label="Correlation ID filter"
              className="h-8 w-full rounded-control border border-strong bg-surface px-2.5 font-mono text-xs text-ink placeholder:text-ink-muted focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            />

            <select
              aria-label="Filter by agent"
              value={agentFilter}
              onChange={(e) => {
                setAgentFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 w-full rounded-control border border-strong bg-surface px-2.5 text-xs text-ink focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            >
              <option value="">All Agents</option>
              {(agentsQuery.data?.items || []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by tool"
              value={toolFilter}
              onChange={(e) => {
                setToolFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 w-full rounded-control border border-strong bg-surface px-2.5 text-xs text-ink focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            >
              <option value="">All Tools</option>
              {(toolsQuery.data?.items || []).map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by decision"
              value={decisionFilter}
              onChange={(e) => {
                setDecisionFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 w-full rounded-control border border-strong bg-surface px-2.5 text-xs text-ink focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            >
              <option value="">All Decisions</option>
              <option value="allow">ALLOW</option>
              <option value="deny">DENY</option>
              <option value="require_approval">REQUIRE_APPROVAL</option>
            </select>

            <select
              aria-label="Filter by event type"
              value={eventTypeFilter}
              onChange={(e) => {
                setEventTypeFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 w-full rounded-control border border-strong bg-surface px-2.5 text-xs text-ink focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            >
              <option value="">Event Type: All</option>
              {Object.entries(STAGE_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort order"
              value={order}
              onChange={(e) => {
                setOrder(e.target.value);
                setPage(1);
              }}
              className="h-8 w-full rounded-control border border-strong bg-surface px-2.5 text-xs text-ink focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            >
              <option value="desc">Newest</option>
              <option value="asc">Oldest</option>
            </select>

            <div className="flex items-center justify-between gap-2 sm:justify-end">
              <span className="text-xs font-medium tabular-nums text-ink-secondary">
                {auditQuery.data?.total ?? 0} total
              </span>
              {hasActiveFilters && (
                <Button variant="ghost" size="xs" onClick={clearAllFilters}>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear
                </Button>
              )}
            </div>
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={filteredRows}
          isLoading={auditQuery.isLoading}
          error={auditQuery.error}
          onRetry={() => auditQuery.refetch()}
          onRowClick={(ev) => setInspectEvent(ev)}
          emptyIcon={FileText}
          emptyTitle="No audit events found"
          emptyDescription="Immutable gateway, approval, execution, and verification events will appear here."
        />

        <Pagination
          page={page}
          pageSize={pageSize}
          total={auditQuery.data?.total || 0}
          totalPages={auditQuery.data?.total_pages || 0}
          onPageChange={setPage}
        />
      </Card>

      {/* Chronological Execution Timeline Drawer */}
      <Drawer
        open={Boolean(timelineCid)}
        onClose={handleCloseTimeline}
        title="Chronological Execution Lifecycle"
        subtitle={timelineCid ? `Correlation ID: ${timelineCid}` : ''}
        width="xl"
      >
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-panel border border-hairline bg-inset px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2 font-mono text-xs">
              <span className="shrink-0 text-ink-secondary">Correlation:</span>
              <span className="truncate font-medium text-ink">{timelineCid}</span>
            </div>
            <CopyButton value={timelineCid} label="Copy CID" />
          </div>

          <p className="text-xs text-ink-secondary">
            Displays only persisted append-only audit events recorded by the gateway for this
            correlation ID in chronological order. Missing stages are never synthesized.
          </p>

          {timelineQuery.isLoading ? (
            <div className="space-y-3" aria-busy="true">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : timelineQuery.isError ? (
            <ErrorState
              title="Unable to load correlation timeline"
              error={timelineQuery.error}
              onRetry={() => timelineQuery.refetch()}
            />
          ) : (timelineQuery.data?.items || []).length === 0 ? (
            <p className="py-8 text-center text-xs text-ink-secondary">
              No persisted audit events found for this correlation ID.
            </p>
          ) : (
            <ol className="relative space-y-4 border-l border-strong pl-5">
              {timelineQuery.data.items.map((ev, index) => (
                <li key={ev.id} className="relative">
                  <span className="absolute -left-[27px] top-2 flex h-4 w-4 items-center justify-center rounded-full border border-strong bg-surface text-accent-text">
                    <GitCommit className="h-3 w-3" aria-hidden="true" />
                  </span>
                  <div className="rounded-panel border border-hairline bg-surface p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink">
                          {index + 1}. {STAGE_LABELS[ev.event_type] || ev.event_type}
                        </span>
                        {ev.chain_seq != null && (
                          <span className="rounded-control border border-hairline bg-inset px-1.5 py-0.5 font-mono text-xs text-ink-secondary">
                            seq #{ev.chain_seq}
                          </span>
                        )}
                        <StatusBadge value={ev.decision} />
                        <StatusBadge value={ev.execution_status} />
                        <StatusBadge value={ev.verification_status} />
                      </div>
                      <span className="flex items-center gap-1 tabular-nums text-xs text-ink-secondary">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {formatDateTime(ev.created_at)}
                      </span>
                    </div>

                    <p className="mt-2 text-ink">{ev.reason}</p>

                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-ink-secondary">
                      <span>
                        target={ev.tool_name}.{ev.action} ({ev.resource})
                      </span>
                      {ev.policy_id && (
                        <span>
                          policy={shortenId(ev.policy_id)} v{ev.policy_version}
                        </span>
                      )}
                      {ev.approval_id && (
                        <Link
                          to={`/approvals?highlight=${ev.approval_id}`}
                          className="text-accent-text hover:underline"
                        >
                          approval={shortenId(ev.approval_id)}
                        </Link>
                      )}
                      {ev.reviewer_id && <span>reviewer={ev.reviewer_id}</span>}
                      {ev.verification_outcome && (
                        <span>outcome={ev.verification_outcome.toUpperCase()}</span>
                      )}
                    </div>

                    {(ev.policy_metadata || ev.execution_metadata) && (
                      <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                        {ev.policy_metadata && (
                          <pre className="overflow-auto rounded-control border border-hairline bg-inset p-2.5 font-mono text-xs text-ink">
                            {JSON.stringify(redactSensitivePayload(ev.policy_metadata), null, 2)}
                          </pre>
                        )}
                        {ev.execution_metadata && (
                          <pre className="overflow-auto rounded-control border border-hairline bg-inset p-2.5 font-mono text-xs text-ink">
                            {JSON.stringify(redactSensitivePayload(ev.execution_metadata), null, 2)}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </Drawer>

      {/* Single Event Inspection Drawer (surfaces cryptographic hash chain + metadata) */}
      <Drawer
        open={Boolean(inspectEvent)}
        onClose={() => setInspectEvent(null)}
        title="Audit Event Record"
        subtitle={inspectEvent ? `Event ${inspectEvent.id}` : ''}
      >
        {inspectEvent && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={inspectEvent.decision} />
              <StatusBadge value={inspectEvent.execution_status} />
              <StatusBadge value={inspectEvent.verification_status} />
            </div>

            <Button
              size="sm"
              variant="outline"
              className="w-full justify-between"
              onClick={() => {
                const cid = inspectEvent.correlation_id;
                setInspectEvent(null);
                setTimelineCid(cid);
              }}
            >
              <span>Inspect Chronological Timeline ({shortenId(inspectEvent.correlation_id)})</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>

            {/* Cryptographic Provenance & Governance Context */}
            <div className="space-y-2.5 rounded-panel border border-hairline bg-inset p-4">
              <h4 className="font-semibold text-ink">Hash-Chain &amp; Governance Provenance</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <span className="text-ink-secondary">Event Type</span>
                  <p className="mt-0.5 font-mono text-ink">
                    {STAGE_LABELS[inspectEvent.event_type] || inspectEvent.event_type}
                  </p>
                </div>
                <div>
                  <span className="text-ink-secondary">Chain Sequence</span>
                  <p className="mt-0.5 font-mono tabular-nums text-ink">
                    {inspectEvent.chain_seq != null ? `#${inspectEvent.chain_seq}` : '—'}
                  </p>
                </div>
                {inspectEvent.policy_id && (
                  <div>
                    <span className="text-ink-secondary">Policy Reference</span>
                    <p className="mt-0.5 font-mono text-ink">
                      {shortenId(inspectEvent.policy_id)} (v{inspectEvent.policy_version ?? '—'})
                    </p>
                  </div>
                )}
                {inspectEvent.approval_id && (
                  <div>
                    <span className="text-ink-secondary">Approval Ticket</span>
                    <p className="mt-0.5">
                      <Link
                        to={`/approvals?highlight=${inspectEvent.approval_id}`}
                        className="font-mono text-accent-text hover:underline"
                      >
                        {shortenId(inspectEvent.approval_id)} →
                      </Link>
                    </p>
                  </div>
                )}
                {inspectEvent.reviewer_id && (
                  <div>
                    <span className="text-ink-secondary">Reviewer &amp; Time</span>
                    <p className="mt-0.5 font-mono text-ink">
                      {inspectEvent.reviewer_id}
                      {inspectEvent.reviewed_at ? ` · ${formatDateTime(inspectEvent.reviewed_at)}` : ''}
                    </p>
                  </div>
                )}
              </div>

              {(inspectEvent.record_hash || inspectEvent.previous_hash) && (
                <div className="space-y-2 border-t border-hairline pt-2.5">
                  {inspectEvent.record_hash && (
                    <div>
                      <span className="text-ink-secondary">Record SHA-256 Digest</span>
                      <div className="mt-1 flex items-center justify-between gap-2 rounded-control border border-hairline bg-surface px-2.5 py-1.5">
                        <code className="min-w-0 break-all font-mono text-xs text-ink">
                          {inspectEvent.record_hash}
                        </code>
                        <CopyButton value={inspectEvent.record_hash} label="Record Hash" iconOnly />
                      </div>
                    </div>
                  )}
                  {inspectEvent.previous_hash && (
                    <div>
                      <span className="text-ink-secondary">Previous Link Hash</span>
                      <div className="mt-1 flex items-center justify-between gap-2 rounded-control border border-hairline bg-surface px-2.5 py-1.5">
                        <code className="min-w-0 break-all font-mono text-xs text-ink-secondary">
                          {inspectEvent.previous_hash}
                        </code>
                        <CopyButton
                          value={inspectEvent.previous_hash}
                          label="Previous Hash"
                          iconOnly
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <h4 className="mb-1.5 font-semibold text-ink">Raw Sanitized Event Payload</h4>
              <pre className="overflow-auto rounded-control border border-hairline bg-inset p-3 font-mono text-xs text-ink">
                {JSON.stringify(redactSensitivePayload(inspectEvent), null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
