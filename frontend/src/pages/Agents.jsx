import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bot, Eye, Plus, Power, Search, X } from 'lucide-react';
import { useAgentsQuery, useUpdateAgentStatusMutation } from '../hooks/useAgents';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime, formatShortTime, shortenId } from '../utils/formatters';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Pagination } from '../components/ui/Pagination';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CopyButton } from '../components/ui/CopyButton';
import { DataTable } from '../components/tables/DataTable';
import { AgentFormModal } from '../components/forms/AgentFormModal';
import { ApiKeyRevealModal } from '../components/forms/ApiKeyRevealModal';

export function Agents() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { canManageConfig, user } = useAuth();
  const toast = useToast();

  const initialStatus = searchParams.get('status') || '';
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [createOpen, setCreateOpen] = useState(false);
  const [issuedSecret, setIssuedSecret] = useState(null);
  const [toggleTarget, setToggleTarget] = useState(null);

  const agentsQuery = useAgentsQuery({
    page,
    page_size: pageSize,
    status: statusFilter || undefined,
  });
  const statusMutation = useUpdateAgentStatusMutation();

  const items = agentsQuery.data?.items || [];
  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (agent) =>
        agent.name.toLowerCase().includes(q) ||
        (agent.description || '').toLowerCase().includes(q) ||
        agent.key_prefix.toLowerCase().includes(q) ||
        agent.id.toLowerCase().includes(q)
    );
  }, [items, searchTerm]);

  const handleStatusChange = (val) => {
    setStatusFilter(val);
    setPage(1);
    if (val) {
      setSearchParams({ status: val });
    } else {
      setSearchParams({});
    }
  };

  const handleConfirmToggle = async () => {
    if (!toggleTarget) return;
    const nextStatus = toggleTarget.status === 'active' ? 'disabled' : 'active';
    try {
      await statusMutation.mutateAsync({ agentId: toggleTarget.id, status: nextStatus });
      toast.success(
        nextStatus === 'active' ? 'Agent enabled' : 'Agent disabled',
        `Agent "${toggleTarget.name}" is now ${nextStatus}.`
      );
      setToggleTarget(null);
    } catch (err) {
      toast.error('Status update failed', err.message);
    }
  };

  const hasFilters = Boolean(searchTerm || statusFilter);
  const clearFilters = () => {
    setSearchTerm('');
    handleStatusChange('');
  };

  const columns = [
    {
      key: 'name',
      header: 'Agent',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (agent) => (
        <div className="max-w-[230px] space-y-0.5">
          <Link
            to={`/agents/${agent.id}`}
            className="block truncate font-semibold text-ink hover:text-accent-text hover:underline"
          >
            {agent.name}
          </Link>
          {agent.description && (
            <p className="truncate text-xs text-ink-secondary" title={agent.description}>
              {agent.description}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'identity',
      header: 'ID · Key Prefix',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (agent) => (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 font-mono text-xs text-ink-secondary">
            <span title={agent.id}>{shortenId(agent.id)}</span>
            <CopyButton value={agent.id} label="Agent ID" iconOnly />
          </div>
          <code className="inline-block rounded-control border border-hairline bg-inset px-1.5 py-0.5 font-mono text-xs text-ink">
            {agent.key_prefix}
          </code>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (agent) => <StatusBadge value={agent.status} />,
    },
    {
      key: 'created_at',
      header: 'Created',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (agent) => (
        <span
          className="whitespace-nowrap tabular-nums text-xs text-ink-secondary"
          title={formatDateTime(agent.created_at)}
        >
          {formatShortTime(agent.created_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'px-3 text-right',
      cellClassName: 'px-3 text-right',
      render: (agent) => (
        <div className="flex items-center justify-end gap-1.5">
          <Link to={`/agents/${agent.id}`}>
            <Button variant="ghost" size="xs">
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Details
            </Button>
          </Link>
          {canManageConfig && (
            <Button variant="outline" size="xs" onClick={() => setToggleTarget(agent)}>
              <Power className="h-3.5 w-3.5" aria-hidden="true" />
              {agent.status === 'active' ? 'Disable' : 'Enable'}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <p className="text-sm text-ink-secondary">
          Manage AI agent identities and credential prefixes. Raw API keys are hashed server-side and shown only once upon registration.
        </p>
        {canManageConfig && (
          <Button className="shrink-0" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Register Agent
          </Button>
        )}
      </div>

      {!canManageConfig && (
        <div className="rounded-panel border border-hairline bg-inset px-4 py-2.5 text-xs text-ink-secondary">
          Read-only view for role <code className="font-mono text-ink">{user?.role}</code>. Agent registration and status changes require <code className="font-mono text-ink">super_admin</code>.
        </div>
      )}

      <Card className="min-w-0">
        <div className="flex flex-col gap-3 border-b border-hairline bg-rail/40 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search name, ID, or key prefix..."
              aria-label="Search agents"
              className="h-8 w-full rounded-control border border-strong bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="agent-status-filter" className="text-xs font-medium text-ink-secondary">
              Status:
            </label>
            <select
              id="agent-status-filter"
              value={statusFilter}
              onChange={(e) => handleStatusChange(e.target.value)}
              className="h-8 rounded-control border border-strong bg-surface px-2.5 text-xs text-ink focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
            {hasFilters && (
              <Button variant="ghost" size="xs" onClick={clearFilters}>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </Button>
            )}
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={filteredItems}
          isLoading={agentsQuery.isLoading}
          error={agentsQuery.error}
          onRetry={() => agentsQuery.refetch()}
          emptyIcon={Bot}
          emptyTitle={searchTerm || statusFilter ? 'No matching agents' : 'No agents registered yet'}
          emptyDescription={
            searchTerm || statusFilter
              ? 'Try clearing your search or status filter.'
              : 'Register your first AI agent to issue a scoped gateway API key.'
          }
          emptyAction={
            !searchTerm && !statusFilter && canManageConfig ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Register Agent
              </Button>
            ) : null
          }
        />

        <Pagination
          page={page}
          pageSize={pageSize}
          total={agentsQuery.data?.total || 0}
          totalPages={agentsQuery.data?.total_pages || 0}
          onPageChange={setPage}
        />
      </Card>

      <AgentFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(created) => {
          setIssuedSecret({
            agentName: created.name,
            keyPrefix: created.key_prefix,
            apiKey: created.api_key,
          });
        }}
      />

      <ApiKeyRevealModal
        open={Boolean(issuedSecret)}
        agentName={issuedSecret?.agentName}
        keyPrefix={issuedSecret?.keyPrefix}
        apiKey={issuedSecret?.apiKey}
        onClose={() => setIssuedSecret(null)}
      />

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={handleConfirmToggle}
        isLoading={statusMutation.isPending}
        variant={toggleTarget?.status === 'active' ? 'danger' : 'success'}
        title={toggleTarget?.status === 'active' ? 'Disable Agent?' : 'Enable Agent?'}
        confirmLabel={toggleTarget?.status === 'active' ? 'Disable Agent' : 'Enable Agent'}
        message={
          toggleTarget?.status === 'active'
            ? `Disabling "${toggleTarget?.name}" immediately blocks all future gateway and MCP tool requests authenticated with its key.`
            : `Re-enabling "${toggleTarget?.name}" restores its ability to evaluate and execute permitted tool calls.`
        }
      />
    </div>
  );
}
