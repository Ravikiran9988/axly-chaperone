import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Archive, ArchiveRestore, ArrowLeft, FileText, Power, ShieldCheck } from 'lucide-react';
import {
  useAgentQuery,
  useArchiveAgentMutation,
  useUnarchiveAgentMutation,
  useUpdateAgentStatusMutation,
} from '../hooks/useAgents';
import { usePoliciesQuery } from '../hooks/usePolicies';
import { useAuditEventsQuery } from '../hooks/useAuditEvents';
import { useApprovalsQuery } from '../hooks/useApprovals';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime, formatShortTime, shortenId } from '../utils/formatters';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CopyButton } from '../components/ui/CopyButton';
import { ErrorState } from '../components/ui/ErrorState';
import { EmptyState } from '../components/ui/EmptyState';
import { Skeleton, TableSkeleton } from '../components/ui/Skeleton';

export function AgentDetails() {
  const { agentId } = useParams();
  const { canManageConfig } = useAuth();
  const toast = useToast();
  const [confirmToggle, setConfirmToggle] = useState(false);
  const [confirmArchiveMode, setConfirmArchiveMode] = useState(null);

  const agentQuery = useAgentQuery(agentId);
  const statusMutation = useUpdateAgentStatusMutation();
  const archiveMutation = useArchiveAgentMutation();
  const unarchiveMutation = useUnarchiveAgentMutation();
  const agentPoliciesQuery = usePoliciesQuery({ agent_id: agentId, page: 1, page_size: 100 });
  const allPoliciesQuery = usePoliciesQuery({ page: 1, page_size: 100 });
  const auditQuery = useAuditEventsQuery({ agent_id: agentId, page: 1, page_size: 20, order: 'desc' });
  const approvalsQuery = useApprovalsQuery({ agent_id: agentId, page: 1, page_size: 10 });

  const agent = agentQuery.data;
  const globalPolicies = (allPoliciesQuery.data?.items || []).filter((p) => p.agent_id === null);
  const agentPolicies = agentPoliciesQuery.data?.items || [];

  const handleConfirmToggle = async () => {
    if (!agent) return;
    const nextStatus = agent.status === 'active' ? 'disabled' : 'active';
    try {
      await statusMutation.mutateAsync({ agentId: agent.id, status: nextStatus });
      toast.success(
        nextStatus === 'active' ? 'Agent enabled' : 'Agent disabled',
        `Agent "${agent.name}" is now ${nextStatus}.`
      );
      setConfirmToggle(false);
    } catch (err) {
      toast.error('Failed to update status', err.message);
    }
  };

  const handleConfirmArchiveAction = async () => {
    if (!agent || !confirmArchiveMode) return;
    try {
      if (confirmArchiveMode === 'archive') {
        await archiveMutation.mutateAsync({ agentId: agent.id });
        toast.success(
          'Agent archived',
          `Agent "${agent.name}" is disabled, archived, and hidden from the default Agents list.`
        );
      } else {
        await unarchiveMutation.mutateAsync({ agentId: agent.id });
        toast.success(
          'Agent unarchived',
          `Agent "${agent.name}" was restored in disabled status. Enable it explicitly to restore access.`
        );
      }
      setConfirmArchiveMode(null);
    } catch (err) {
      toast.error(
        confirmArchiveMode === 'archive' ? 'Failed to archive agent' : 'Failed to unarchive agent',
        err.message
      );
    }
  };

  if (agentQuery.isLoading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (agentQuery.isError) {
    return (
      <ErrorState
        title="Failed to load agent details"
        error={agentQuery.error}
        onRetry={() => agentQuery.refetch()}
      />
    );
  }

  const policiesLoading = agentPoliciesQuery.isLoading || allPoliciesQuery.isLoading;
  const policiesError = agentPoliciesQuery.error || allPoliciesQuery.error;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/agents"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Agents
        </Link>
        {canManageConfig && (
          <div className="flex flex-wrap items-center gap-2">
            {!agent.archived_at ? (
              <>
                <Button
                  variant={agent.status === 'active' ? 'danger' : 'success'}
                  size="sm"
                  onClick={() => setConfirmToggle(true)}
                >
                  <Power className="h-3.5 w-3.5" aria-hidden="true" />
                  {agent.status === 'active' ? 'Disable Agent' : 'Enable Agent'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmArchiveMode('archive')}
                >
                  <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                  Archive Agent
                </Button>
              </>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmArchiveMode('unarchive')}
              >
                <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                Unarchive Agent
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Identity Overview */}
      <Card className="min-w-0">
        <CardHeader>
          <div className="flex flex-wrap items-center gap-3">
            <CardTitle className="text-base">{agent.name}</CardTitle>
            {agent.archived_at && <StatusBadge value="archived" />}
            <StatusBadge value={agent.status} />
          </div>
          <div className="flex min-w-0 items-center gap-2 font-mono text-xs text-ink-secondary">
            <span className="truncate">{agent.id}</span>
            <CopyButton value={agent.id} label="ID" iconOnly />
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-5">
          <div className="min-w-0">
            <span className="text-ink-secondary">Key Prefix</span>
            <p className="mt-1 truncate font-mono font-medium text-ink">{agent.key_prefix}</p>
          </div>
          <div>
            <span className="text-ink-secondary">Created</span>
            <p className="mt-1 tabular-nums text-ink">{formatDateTime(agent.created_at)}</p>
          </div>
          <div>
            <span className="text-ink-secondary">Updated</span>
            <p className="mt-1 tabular-nums text-ink">{formatDateTime(agent.updated_at)}</p>
          </div>
          <div>
            <span className="text-ink-secondary">Archive State</span>
            <p className="mt-1 tabular-nums text-ink">
              {agent.archived_at ? `Archived ${formatDateTime(agent.archived_at)}` : 'Not archived'}
            </p>
          </div>
          <div className="min-w-0">
            <span className="text-ink-secondary">Description</span>
            <p className="mt-1 text-ink">{agent.description || 'No description provided'}</p>
          </div>
        </CardContent>
      </Card>

      {/* Associated Policies */}
      <Card className="min-w-0">
        <CardHeader>
          <div className="min-w-0">
            <CardTitle>Associated Policies</CardTitle>
            <CardDescription>
              Agent-scoped rules ({agentPolicies.length}) and global rules ({globalPolicies.length}) evaluated for this agent
            </CardDescription>
          </div>
          <Link to="/policies">
            <Button variant="outline" size="xs">
              Manage Policies
            </Button>
          </Link>
        </CardHeader>
        <CardContent className="min-w-0 p-0">
          {policiesLoading ? (
            <TableSkeleton rows={4} cols={5} />
          ) : policiesError ? (
            <div className="p-4">
              <ErrorState
                title="Unable to load associated policies"
                error={policiesError}
                onRetry={() => {
                  agentPoliciesQuery.refetch();
                  allPoliciesQuery.refetch();
                }}
              />
            </div>
          ) : agentPolicies.length === 0 && globalPolicies.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="No policies apply to this agent"
              description="By default, zero matching policies result in DENY for all tool requests."
              className="py-8"
            />
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {[
                ...agentPolicies.map((p) => ({ ...p, _scope: 'Agent-Specific' })),
                ...globalPolicies.map((p) => ({ ...p, _scope: 'Global' })),
              ].map((policy) => (
                <div
                  key={policy.id}
                  className="flex flex-col justify-between gap-2 px-5 py-3 text-xs sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{policy.name}</span>
                      <StatusBadge value={policy.decision} />
                      <span className="rounded-control border border-hairline bg-inset px-1.5 py-0.5 text-xs text-ink-secondary">
                        {policy._scope}
                      </span>
                      {!policy.enabled && <StatusBadge value="disabled" />}
                    </div>
                    <p className="truncate font-mono text-xs text-ink-secondary">
                      {policy.tool_name} · action={policy.action} · scope={policy.resource_scope}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-xs tabular-nums text-ink-secondary">
                    <span>Priority: {policy.priority}</span>
                    <span>v{policy.version}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent Activity & Approvals */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <div className="min-w-0">
              <CardTitle>Recent Audit Activity</CardTitle>
              <CardDescription>Latest gateway events involving this agent</CardDescription>
            </div>
            <Link
              to={`/audit-logs?agent_id=${agent.id}`}
              className="shrink-0 text-xs font-medium text-accent-text hover:underline"
            >
              View in Audit Logs
            </Link>
          </CardHeader>
          <CardContent className="min-w-0 p-0">
            {auditQuery.isLoading ? (
              <TableSkeleton rows={4} cols={3} />
            ) : auditQuery.isError ? (
              <div className="p-4">
                <ErrorState
                  title="Unable to load audit activity"
                  error={auditQuery.error}
                  onRetry={() => auditQuery.refetch()}
                />
              </div>
            ) : (auditQuery.data?.items || []).length === 0 ? (
              <EmptyState
                icon={FileText}
                title="No activity recorded"
                description="This agent has not submitted any gateway requests yet."
                className="py-8"
              />
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {auditQuery.data.items.slice(0, 10).map((ev) => (
                  <li key={ev.id} className="min-w-0 px-5 py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge value={ev.decision} />
                      <span className="shrink-0 tabular-nums text-xs text-ink-secondary">
                        {ev.chain_seq != null ? `#${ev.chain_seq} · ` : ''}
                        {formatShortTime(ev.created_at)}
                      </span>
                    </div>
                    <p className="mt-1.5 truncate font-mono text-xs text-ink">
                      {ev.tool_name}.{ev.action} → {ev.resource}
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2 text-xs text-ink-secondary">
                      <span className="truncate">{ev.event_type}</span>
                      <Link
                        to={`/audit-logs?correlation_id=${encodeURIComponent(ev.correlation_id)}`}
                        className="shrink-0 font-mono text-accent-text hover:underline"
                      >
                        {shortenId(ev.correlation_id)}
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <div className="min-w-0">
              <CardTitle>Agent Approval Requests</CardTitle>
              <CardDescription>Recent human approval gates triggered by this agent</CardDescription>
            </div>
            <Link
              to={`/approvals?agent_id=${agent.id}`}
              className="shrink-0 text-xs font-medium text-accent-text hover:underline"
            >
              Open Approvals
            </Link>
          </CardHeader>
          <CardContent className="min-w-0 p-0">
            {approvalsQuery.isLoading ? (
              <TableSkeleton rows={4} cols={3} />
            ) : approvalsQuery.isError ? (
              <div className="p-4">
                <ErrorState
                  title="Unable to load approval history"
                  error={approvalsQuery.error}
                  onRetry={() => approvalsQuery.refetch()}
                />
              </div>
            ) : (approvalsQuery.data?.items || []).length === 0 ? (
              <EmptyState
                title="No approval history"
                description="Approval requests generated by this agent will appear here."
                className="py-8"
              />
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {approvalsQuery.data.items.map((ap) => (
                  <li key={ap.id} className="min-w-0 px-5 py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        to={`/approvals?highlight=${ap.id}`}
                        className="truncate font-mono font-semibold text-ink hover:text-accent-text hover:underline"
                      >
                        {ap.tool_name}.{ap.action}
                      </Link>
                      <StatusBadge value={ap.status} />
                    </div>
                    <p className="mt-1 truncate font-mono text-xs text-ink-secondary">
                      {ap.resource}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmToggle}
        onClose={() => setConfirmToggle(false)}
        onConfirm={handleConfirmToggle}
        isLoading={statusMutation.isPending}
        variant={agent.status === 'active' ? 'danger' : 'success'}
        title={agent.status === 'active' ? 'Disable Agent?' : 'Enable Agent?'}
        confirmLabel={agent.status === 'active' ? 'Disable Agent' : 'Enable Agent'}
        message={
          agent.status === 'active'
            ? `Disabling "${agent.name}" immediately rejects any incoming gateway or MCP requests using its API key.`
            : `Enabling "${agent.name}" restores gateway access subject to active security policies.`
        }
      />

      <ConfirmDialog
        open={Boolean(confirmArchiveMode)}
        onClose={() => setConfirmArchiveMode(null)}
        onConfirm={handleConfirmArchiveAction}
        isLoading={archiveMutation.isPending || unarchiveMutation.isPending}
        variant={confirmArchiveMode === 'archive' ? 'danger' : 'primary'}
        title={confirmArchiveMode === 'archive' ? 'Archive Agent?' : 'Unarchive Agent?'}
        confirmLabel={confirmArchiveMode === 'archive' ? 'Archive Agent' : 'Unarchive Agent'}
        message={
          confirmArchiveMode === 'archive'
            ? `Archiving "${agent.name}" immediately disables it, blocks future authentication, and hides it from the default Agents list while preserving all policies, approvals, and audit history.`
            : `Unarchiving "${agent.name}" restores it to the default Agents list in DISABLED status. An administrator must explicitly enable it before it can authenticate again.`
        }
      />
    </div>
  );
}
