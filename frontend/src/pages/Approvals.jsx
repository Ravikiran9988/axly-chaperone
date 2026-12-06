import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Clock,
  Eye,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  useApprovalQuery,
  useApprovalsQuery,
  useApproveMutation,
  useRejectMutation,
} from '../hooks/useApprovals';
import { useAgentsQuery } from '../hooks/useAgents';
import { useToolsQuery } from '../hooks/useTools';
import { useAuditEventsQuery, useCorrelationTimelineQuery } from '../hooks/useAuditEvents';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  formatDateTime,
  formatRelativeTime,
  isExpiredTimestamp,
  shortenId,
} from '../utils/formatters';
import { redactSensitivePayload } from '../utils/redaction';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Pagination } from '../components/ui/Pagination';
import { Drawer } from '../components/ui/Drawer';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CopyButton } from '../components/ui/CopyButton';
import { Textarea } from '../components/ui/Input';
import { Skeleton } from '../components/ui/Skeleton';
import { ErrorState } from '../components/ui/ErrorState';
import { DataTable } from '../components/tables/DataTable';

const STATUS_TABS = [
  { value: 'pending', label: 'Pending' },
  { value: '', label: 'All' },
  { value: 'executed', label: 'Executed' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'expired', label: 'Expired' },
  { value: 'failed', label: 'Failed' },
];

export function Approvals() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { canApprove, user } = useAuth();
  const toast = useToast();

  const highlightId = searchParams.get('highlight') || '';
  const initialAgent = searchParams.get('agent_id') || '';

  const [statusFilter, setStatusFilter] = useState(highlightId ? '' : 'pending');
  const [agentFilter, setAgentFilter] = useState(initialAgent);
  const [toolFilter, setToolFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [selectedId, setSelectedId] = useState(highlightId || null);
  const [comment, setComment] = useState('');
  const [confirmAction, setConfirmAction] = useState(null); // { type: 'approve'|'reject', executeNow: boolean }
  const [lastActionResult, setLastActionResult] = useState(null);

  useEffect(() => {
    if (highlightId) {
      setSelectedId(highlightId);
      setStatusFilter('');
    }
  }, [highlightId]);

  const approvalsQuery = useApprovalsQuery({
    page,
    page_size: pageSize,
    status: statusFilter || undefined,
    agent_id: agentFilter || undefined,
    tool_name: toolFilter || undefined,
  });
  const detailQuery = useApprovalQuery(selectedId);
  const agentsQuery = useAgentsQuery({ page: 1, page_size: 100, include_archived: true });
  const toolsQuery = useToolsQuery({ page: 1, page_size: 100 });
  const policyAuditReasonsQuery = useAuditEventsQuery({
    decision: 'require_approval',
    page: 1,
    page_size: 100,
    order: 'desc',
  });

  const selectedApproval =
    detailQuery.data ||
    (approvalsQuery.data?.items || []).find((item) => item.id === selectedId) ||
    null;

  const correlationAuditQuery = useCorrelationTimelineQuery(selectedApproval?.correlation_id);

  const approveMutation = useApproveMutation();
  const rejectMutation = useRejectMutation();

  const agents = agentsQuery.data?.items || [];
  const tools = toolsQuery.data?.items || [];
  const agentMap = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);
  const toolMap = useMemo(() => new Map(tools.map((t) => [t.name, t])), [tools]);
  const reasonByCorrelation = useMemo(() => {
    const map = new Map();
    for (const ev of policyAuditReasonsQuery.data?.items || []) {
      if (ev.event_type === 'policy_evaluation' || !map.has(ev.correlation_id)) {
        map.set(ev.correlation_id, ev.reason);
      }
    }
    return map;
  }, [policyAuditReasonsQuery.data]);

  const selectedPolicyEvent = useMemo(() => {
    const events = correlationAuditQuery.data?.items || [];
    return (
      events.find((e) => e.event_type === 'policy_evaluation') ||
      events.find((e) => e.event_type === 'approval_requested') ||
      null
    );
  }, [correlationAuditQuery.data]);

  const handleOpenApproval = (approval) => {
    setSelectedId(approval.id);
    setComment('');
    setLastActionResult(null);
  };

  const handleCloseDrawer = () => {
    setSelectedId(null);
    setComment('');
    setLastActionResult(null);
    if (searchParams.has('highlight')) {
      const next = new URLSearchParams(searchParams);
      next.delete('highlight');
      setSearchParams(next);
    }
  };

  const handleConfirmDecision = async () => {
    if (!selectedApproval || !confirmAction) return;
    try {
      if (confirmAction.type === 'approve') {
        const res = await approveMutation.mutateAsync({
          approvalId: selectedApproval.id,
          comment,
          executeNow: confirmAction.executeNow,
        });
        setLastActionResult(res);
        toast.success(
          res.execution_status === 'EXECUTED'
            ? 'Approved, executed & verified'
            : res.execution_status === 'FAILED'
              ? 'Approved, execution failed'
              : 'Request approved',
          `Approval ${shortenId(selectedApproval.id)} resolved (${res.approval.status.toUpperCase()}).`
        );
      } else {
        const res = await rejectMutation.mutateAsync({
          approvalId: selectedApproval.id,
          comment,
        });
        setLastActionResult(res);
        toast.warning(
          'Request rejected',
          `Approval ${shortenId(selectedApproval.id)} rejected; tool was never executed.`
        );
      }
      setConfirmAction(null);
      setComment('');
    } catch (err) {
      setConfirmAction(null);
      toast.error('Approval action failed', err.message);
      approvalsQuery.refetch();
      detailQuery.refetch();
    }
  };

  const columns = [
    {
      key: 'agent',
      header: 'Agent',
      render: (ap) => {
        const agent = agentMap.get(ap.agent_id);
        return (
          <div className="min-w-0">
            <div className="font-medium text-ink">
              {agent?.name || shortenId(ap.agent_id)}
            </div>
            <div className="font-mono text-xs text-ink-secondary">
              {agent?.key_prefix || shortenId(ap.agent_id)}
            </div>
          </div>
        );
      },
    },
    {
      key: 'tool',
      header: 'Tool · Action · Resource',
      render: (ap) => {
        const tool = toolMap.get(ap.tool_name);
        return (
          <div className="max-w-[260px] space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-xs font-semibold text-ink">
                {ap.tool_name}.{ap.action}
              </span>
              {tool && <StatusBadge value={tool.risk_level} />}
            </div>
            <p className="truncate font-mono text-xs text-ink-secondary" title={ap.resource}>
              {ap.resource}
            </p>
            {reasonByCorrelation.get(ap.correlation_id) && (
              <p
                className="truncate text-xs text-ink-muted"
                title={reasonByCorrelation.get(ap.correlation_id)}
              >
                {reasonByCorrelation.get(ap.correlation_id)}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (ap) => <StatusBadge value={ap.status} />,
    },
    {
      key: 'requested_at',
      header: 'Requested / Expires',
      render: (ap) => {
        const elapsed = ap.status === 'pending' && isExpiredTimestamp(ap.expires_at);
        return (
          <div className="space-y-0.5 whitespace-nowrap text-xs tabular-nums">
            <div className="text-ink">{formatDateTime(ap.requested_at)}</div>
            <div
              className={
                elapsed
                  ? 'font-medium [color:var(--status-danger-fg)]'
                  : 'text-ink-secondary'
              }
            >
              {ap.status === 'pending'
                ? elapsed
                  ? `Expired (${formatRelativeTime(ap.expires_at)})`
                  : `Expires ${formatRelativeTime(ap.expires_at)}`
                : ap.reviewer_id
                  ? `Reviewed by ${ap.reviewer_id}`
                  : `Expires ${formatDateTime(ap.expires_at)}`}
            </div>
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Review',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (ap) => (
        <Button
          variant={ap.status === 'pending' ? 'primary' : 'outline'}
          size="xs"
          onClick={() => handleOpenApproval(ap)}
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          {ap.status === 'pending' ? 'Review' : 'Details'}
        </Button>
      ),
    },
  ];

  const isPendingApproval = selectedApproval?.status === 'pending';
  const clientElapsed = isPendingApproval && isExpiredTimestamp(selectedApproval?.expires_at);
  const redactedPayload = useMemo(
    () => redactSensitivePayload(selectedApproval?.sanitized_arguments || {}),
    [selectedApproval]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <p className="text-sm text-ink-secondary">
          Human-in-the-loop governance queue for sensitive actions gated by <code>REQUIRE_APPROVAL</code> policies. Payloads are SHA-256 bound to prevent tampering.
        </p>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-hairline pb-3">
        {STATUS_TABS.map((tab) => {
          const active = statusFilter === tab.value;
          return (
            <button
              key={tab.label}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setStatusFilter(tab.value);
                setPage(1);
              }}
              className={`min-h-[32px] rounded-control border px-3 py-1.5 text-xs font-medium transition-colors duration-150 ease-ledger ${
                active
                  ? 'border-transparent bg-accent text-accent-ink font-semibold'
                  : 'border-hairline bg-surface text-ink-secondary hover:bg-hovertint hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <Card className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-rail/40 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter approvals by agent"
              value={agentFilter}
              onChange={(e) => {
                setAgentFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-control border border-strong bg-surface px-2.5 text-xs text-ink focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            >
              <option value="">All Agents</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter approvals by tool"
              value={toolFilter}
              onChange={(e) => {
                setToolFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-control border border-strong bg-surface px-2.5 text-xs text-ink focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            >
              <option value="">All Tools</option>
              {tools.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <span className="text-xs font-medium tabular-nums text-ink-secondary">
            Total matching: {approvalsQuery.data?.total ?? 0}
          </span>
        </div>

        <DataTable
          columns={columns}
          rows={approvalsQuery.data?.items || []}
          isLoading={approvalsQuery.isLoading}
          error={approvalsQuery.error}
          onRetry={() => approvalsQuery.refetch()}
          onRowClick={handleOpenApproval}
          emptyIcon={CheckSquare}
          emptyTitle={
            statusFilter === 'pending' ? 'No pending approval requests' : 'No approval records found'
          }
          emptyDescription="When an agent attempts an action matching a REQUIRE_APPROVAL policy, it appears here for review."
        />

        <Pagination
          page={page}
          pageSize={pageSize}
          total={approvalsQuery.data?.total || 0}
          totalPages={approvalsQuery.data?.total_pages || 0}
          onPageChange={setPage}
        />
      </Card>

      {/* Approval Inspection & Decision Drawer */}
      <Drawer
        open={Boolean(selectedId)}
        onClose={handleCloseDrawer}
        title="Approval Request Inspection"
        subtitle={selectedApproval ? `ID: ${selectedApproval.id}` : selectedId ? `ID: ${selectedId}` : ''}
        width="xl"
      >
        {!selectedApproval && detailQuery.isLoading ? (
          <div className="space-y-4" aria-busy="true" aria-label="Loading approval details">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : !selectedApproval && detailQuery.isError ? (
          <ErrorState
            title="Unable to load approval request"
            error={detailQuery.error}
            onRetry={() => detailQuery.refetch()}
          />
        ) : (
          selectedApproval && (
            <div className="space-y-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge value={selectedApproval.status} />
                  {toolMap.get(selectedApproval.tool_name) && (
                    <StatusBadge value={toolMap.get(selectedApproval.tool_name).risk_level} />
                  )}
                </div>
                <Link
                  to={`/audit-logs?correlation_id=${encodeURIComponent(selectedApproval.correlation_id)}`}
                  className="font-mono text-xs font-medium text-accent-text hover:underline"
                >
                  Trace Correlation ({shortenId(selectedApproval.correlation_id)}) →
                </Link>
              </div>

              {clientElapsed && (
                <div className="flex items-start gap-2 rounded-control border status-badge-warning p-3 text-xs">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    This approval&apos;s TTL ({formatDateTime(selectedApproval.expires_at)}) appears
                    elapsed. Attempting approval will atomically transition it to EXPIRED.
                  </span>
                </div>
              )}

              {/* Metadata grid */}
              <div className="grid gap-3 rounded-panel border border-hairline bg-inset p-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <span className="text-ink-secondary">Agent Identity</span>
                  <p className="mt-0.5 font-semibold text-ink">
                    {agentMap.get(selectedApproval.agent_id)?.name || 'Unknown Agent'}
                  </p>
                  <p className="truncate font-mono text-xs text-ink-secondary">
                    {selectedApproval.agent_id}
                  </p>
                </div>
                <div className="min-w-0">
                  <span className="text-ink-secondary">Tool &amp; Action</span>
                  <p className="mt-0.5 font-mono font-semibold text-ink">
                    {selectedApproval.tool_name} · {selectedApproval.action}
                  </p>
                </div>
                <div className="min-w-0 sm:col-span-2">
                  <span className="text-ink-secondary">Target Resource</span>
                  <div className="mt-1 flex items-center justify-between gap-2 rounded-control border border-hairline bg-surface px-2.5 py-1.5">
                    <code className="min-w-0 break-all font-mono text-ink">
                      {selectedApproval.resource}
                    </code>
                    <CopyButton value={selectedApproval.resource} label="Resource" iconOnly />
                  </div>
                </div>
                <div>
                  <span className="text-ink-secondary">Requested At</span>
                  <p className="mt-0.5 tabular-nums text-ink">
                    {formatDateTime(selectedApproval.requested_at)}
                  </p>
                </div>
                <div>
                  <span className="text-ink-secondary">Expires At</span>
                  <p className="mt-0.5 tabular-nums text-ink">
                    {formatDateTime(selectedApproval.expires_at)}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-ink-secondary">Policy Reason</span>
                  <p className="mt-0.5 text-ink">
                    {selectedPolicyEvent?.reason ||
                      (correlationAuditQuery.isLoading
                        ? 'Loading policy rationale from audit log...'
                        : 'Policy reason unavailable in audit log.')}
                  </p>
                </div>
              </div>

              {/* Immutable Sanitized Payload */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-semibold text-ink">
                    Immutable Request Payload (Redacted)
                  </h4>
                  <span className="text-xs text-ink-secondary">
                    SHA-256 bound on server
                  </span>
                </div>
                <pre className="max-h-60 overflow-auto rounded-control border border-hairline bg-inset p-3 font-mono text-xs text-ink">
                  {JSON.stringify(redactedPayload, null, 2)}
                </pre>
              </div>

              {/* Immediate post-action verification output */}
              {lastActionResult && (
                <div className="space-y-2 rounded-panel border border-hairline bg-inset p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-ink">Resolution Result</span>
                    <StatusBadge value={lastActionResult.approval?.status} />
                  </div>
                  {lastActionResult.verification && (
                    <div className="flex items-start gap-2 rounded-control border border-hairline bg-surface p-2.5">
                      <ShieldCheck
                        className="mt-0.5 h-4 w-4 shrink-0 [color:var(--status-allow-fg)]"
                        aria-hidden="true"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-ink">Verification:</span>
                          <StatusBadge value={lastActionResult.verification.status} />
                        </div>
                        <p className="mt-1 text-ink-secondary">
                          {lastActionResult.verification.message}
                        </p>
                      </div>
                    </div>
                  )}
                  {lastActionResult.output && (
                    <pre className="max-h-40 overflow-auto rounded-control border border-hairline bg-surface p-2.5 font-mono text-xs text-ink">
                      {JSON.stringify(redactSensitivePayload(lastActionResult.output), null, 2)}
                    </pre>
                  )}
                </div>
              )}

              {/* Resolution audit metadata for resolved approvals */}
              {selectedApproval.status !== 'pending' && (
                <div className="space-y-2 rounded-panel border border-hairline bg-surface p-4">
                  <h4 className="font-semibold text-ink">Review &amp; Execution Record</h4>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <span className="text-ink-secondary">Reviewer ID</span>
                      <p className="mt-0.5 font-mono text-ink">
                        {selectedApproval.reviewer_id || '—'}
                      </p>
                    </div>
                    <div>
                      <span className="text-ink-secondary">Reviewed At</span>
                      <p className="mt-0.5 tabular-nums text-ink">
                        {formatDateTime(selectedApproval.reviewed_at)}
                      </p>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-ink-secondary">Reviewer Comment</span>
                      <p className="mt-0.5 text-ink">
                        {selectedApproval.reviewer_comment || '—'}
                      </p>
                    </div>
                  </div>
                  {selectedApproval.execution_result_reference && (
                    <div>
                      <span className="text-ink-secondary">
                        Execution &amp; Verification Reference
                      </span>
                      <pre className="mt-1 max-h-40 overflow-auto rounded-control border border-hairline bg-inset p-2.5 font-mono text-xs text-ink">
                        {JSON.stringify(
                          redactSensitivePayload(selectedApproval.execution_result_reference),
                          null,
                          2
                        )}
                      </pre>
                    </div>
                  )}
                </div>
              )}

              {/* Review Decision Controls (strictly shown for PENDING requests + approver/super_admin RBAC) */}
              {isPendingApproval && (
                canApprove ? (
                  <div className="space-y-4 rounded-panel border border-strong bg-surface p-4">
                    <Textarea
                      label="Reviewer Comment (optional)"
                      placeholder="Document rationale for approving or rejecting this request..."
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      rows={2}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => setConfirmAction({ type: 'reject', executeNow: false })}
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Reject Request
                      </Button>

                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setConfirmAction({ type: 'approve', executeNow: false })}
                        >
                          Approve Only (2-Step)
                        </Button>
                        <Button
                          variant="success"
                          size="sm"
                          onClick={() => setConfirmAction({ type: 'approve', executeNow: true })}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Approve &amp; Execute Now
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 rounded-panel border border-hairline bg-inset p-3.5 text-xs text-ink-secondary">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                    <span>
                      Read-only mode: role <code className="font-mono text-ink">{user?.role}</code>{' '}
                      can inspect approval tickets, while approving or rejecting requires an{' '}
                      <code className="font-mono text-ink">approver</code> or{' '}
                      <code className="font-mono text-ink">super_admin</code> session.
                    </span>
                  </div>
                )
              )}
            </div>
          )
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={handleConfirmDecision}
        isLoading={approveMutation.isPending || rejectMutation.isPending}
        variant={confirmAction?.type === 'reject' ? 'danger' : 'success'}
        title={
          confirmAction?.type === 'reject'
            ? 'Confirm Rejection'
            : confirmAction?.executeNow
              ? 'Confirm Approval & Immediate Execution'
              : 'Confirm 2-Step Approval'
        }
        confirmLabel={
          confirmAction?.type === 'reject'
            ? 'Reject Request'
            : confirmAction?.executeNow
              ? 'Approve & Execute'
              : 'Approve Only'
        }
        message={
          confirmAction?.type === 'reject'
            ? `Rejecting this request permanently blocks execution of ${selectedApproval?.tool_name}.${selectedApproval?.action} on "${selectedApproval?.resource}".`
            : confirmAction?.executeNow
              ? `Approving will immediately re-evaluate policies, dispatch ${selectedApproval?.tool_name}.${selectedApproval?.action} on "${selectedApproval?.resource}" once, and verify the resulting state.`
              : `Approving marks this request APPROVED so the agent can execute it once using approval_id with strict payload-hash verification.`
        }
        details={
          <div className="rounded-control border border-hairline bg-inset px-3 py-2 text-xs">
            <div className="flex items-center gap-1.5 text-ink-secondary">
              <AlertTriangle
                className="h-3.5 w-3.5 shrink-0 [color:var(--status-warn-fg)]"
                aria-hidden="true"
              />
              <span>This governance decision is audited and cannot be undone.</span>
            </div>
          </div>
        }
      />
    </div>
  );
}
