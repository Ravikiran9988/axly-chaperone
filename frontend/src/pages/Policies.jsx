import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  Info,
  Plus,
  Power,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { usePoliciesQuery, useUpdatePolicyMutation } from '../hooks/usePolicies';
import { useAgentsQuery } from '../hooks/useAgents';
import { useToolsQuery } from '../hooks/useTools';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { detectBroadPolicyRisks } from '../utils/validators';
import { formatDateTime } from '../utils/formatters';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Pagination } from '../components/ui/Pagination';
import { Drawer } from '../components/ui/Drawer';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DataTable } from '../components/tables/DataTable';
import { PolicyFormModal } from '../components/forms/PolicyFormModal';

export function Policies() {
  const { canManageConfig, user } = useAuth();
  const toast = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [agentFilter, setAgentFilter] = useState('');
  const [toolFilter, setToolFilter] = useState('');
  const [decisionFilter, setDecisionFilter] = useState('');
  const [enabledFilter, setEnabledFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState(null);
  const [detailPolicy, setDetailPolicy] = useState(null);
  const [togglePolicy, setTogglePolicy] = useState(null);

  const agentsQuery = useAgentsQuery({ page: 1, page_size: 100, include_archived: true });
  const toolsQuery = useToolsQuery({ page: 1, page_size: 100 });
  const policiesQuery = usePoliciesQuery({
    page,
    page_size: pageSize,
    agent_id: agentFilter || undefined,
    tool_name: toolFilter || undefined,
    decision: decisionFilter || undefined,
    enabled: enabledFilter === '' ? undefined : enabledFilter === 'true',
  });
  const updateMutation = useUpdatePolicyMutation();

  const agents = agentsQuery.data?.items || [];
  const tools = toolsQuery.data?.items || [];
  const agentMap = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);

  const items = policiesQuery.data?.items || [];
  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.tool_name.toLowerCase().includes(q) ||
        p.action.toLowerCase().includes(q) ||
        p.resource_scope.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
    );
  }, [items, searchTerm]);

  const handleConfirmToggle = async () => {
    if (!togglePolicy) return;
    const nextEnabled = !togglePolicy.enabled;
    try {
      const updated = await updateMutation.mutateAsync({
        policyId: togglePolicy.id,
        payload: { enabled: nextEnabled },
      });
      toast.success(
        nextEnabled ? 'Policy enabled' : 'Policy disabled',
        `Policy "${updated.name}" updated to v${updated.version}.`
      );
      setTogglePolicy(null);
    } catch (err) {
      toast.error('Failed to update policy', err.message);
    }
  };

  const hasFilters = Boolean(searchTerm || agentFilter || toolFilter || decisionFilter || enabledFilter);
  const clearFilters = () => {
    setSearchTerm('');
    setAgentFilter('');
    setToolFilter('');
    setDecisionFilter('');
    setEnabledFilter('');
    setPage(1);
  };

  const columns = [
    {
      key: 'name',
      header: 'Policy',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (policy) => {
        const risks = detectBroadPolicyRisks(policy);
        return (
          <div className="max-w-[210px] space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setDetailPolicy(policy);
                }}
                className="text-left text-xs font-semibold text-ink hover:text-accent-text hover:underline"
              >
                {policy.name}
              </button>
              {risks.length > 0 && (
                <span
                  title={risks.join(' ')}
                  className="inline-flex items-center gap-1 rounded-control border status-badge-warning px-1.5 py-0.5 text-xs font-medium"
                >
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  Broad
                </span>
              )}
            </div>
            {policy.description && (
              <p className="truncate text-xs text-ink-secondary" title={policy.description}>
                {policy.description}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: 'target',
      header: 'Scope · Target',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (policy) => {
        const agentName = policy.agent_id ? agentMap.get(policy.agent_id)?.name || policy.agent_id : null;
        return (
          <div className="max-w-[230px] space-y-0.5">
            <div className="truncate text-xs font-medium text-ink">
              {agentName ? (
                <span className="font-mono">{agentName}</span>
              ) : (
                <span className="text-ink-secondary">Global (All Agents)</span>
              )}
            </div>
            <div className="truncate font-mono text-xs text-ink">
              {policy.tool_name} · <span className="text-accent-text">{policy.action}</span>
            </div>
            <div className="truncate font-mono text-xs text-ink-secondary" title={policy.resource_scope}>
              {policy.resource_scope}
            </div>
          </div>
        );
      },
    },
    {
      key: 'decision',
      header: 'Decision · Priority',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (policy) => (
        <div className="space-y-1">
          <StatusBadge value={policy.decision} />
          <div className="tabular-nums text-xs text-ink-secondary">
            Priority <span className="font-semibold text-ink">{policy.priority}</span> · v{policy.version}
          </div>
        </div>
      ),
    },
    {
      key: 'enabled',
      header: 'State',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (policy) => <StatusBadge value={policy.enabled ? 'enabled' : 'disabled'} />,
    },
    ...(canManageConfig
      ? [
          {
            key: 'actions',
            header: 'Actions',
            headerClassName: 'px-3 text-right',
            cellClassName: 'px-3 text-right',
            render: (policy) => (
              <div className="flex items-center justify-end gap-1.5">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setEditingPolicy(policy);
                    setFormModalOpen(true);
                  }}
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </Button>
                <Button variant="outline" size="xs" onClick={() => setTogglePolicy(policy)}>
                  <Power className="h-3.5 w-3.5" aria-hidden="true" />
                  {policy.enabled ? 'Disable' : 'Enable'}
                </Button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <p className="text-sm text-ink-secondary">
          Deterministic policy engine rules. Policies are versioned and disabled rather than deleted to preserve audit traceability.
        </p>
        {canManageConfig && (
          <Button
            className="shrink-0"
            onClick={() => {
              setEditingPolicy(null);
              setFormModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create Policy
          </Button>
        )}
      </div>

      {/* Policy precedence reminder */}
      <div className="flex items-start gap-3 rounded-panel border border-hairline bg-surface p-3.5 text-xs text-ink-secondary">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
        <div>
          <span className="font-semibold text-ink">Evaluation Precedence:</span> Default{' '}
          <strong className="text-ink">DENY</strong> when zero policies match. Any matching{' '}
          <strong className="text-ink">DENY</strong> rule hard-blocks regardless of numeric priority — human approvals can never override an explicit DENY. Between{' '}
          <strong className="text-ink">ALLOW</strong> and{' '}
          <strong className="text-ink">REQUIRE_APPROVAL</strong>, highest priority wins (ties favor{' '}
          <strong className="text-ink">REQUIRE_APPROVAL</strong>).
        </div>
      </div>

      {!canManageConfig && (
        <div className="rounded-panel border border-hairline bg-inset px-4 py-2.5 text-xs text-ink-secondary">
          Read-only view for role <code className="font-mono text-ink">{user?.role}</code>. Modifying rules requires a <code className="font-mono text-ink">super_admin</code> session.
        </div>
      )}

      <Card className="min-w-0">
        <div className="space-y-3 border-b border-hairline bg-rail/40 p-4">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative sm:col-span-2 lg:col-span-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search name, action, or scope..."
                aria-label="Search policies"
                className="h-8 w-full rounded-control border border-strong bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
              />
            </div>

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
              {agents.map((a) => (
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
              {tools.map((t) => (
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

            <div className="flex items-center gap-2">
              <select
                aria-label="Filter by policy state"
                value={enabledFilter}
                onChange={(e) => {
                  setEnabledFilter(e.target.value);
                  setPage(1);
                }}
                className="h-8 w-full rounded-control border border-strong bg-surface px-2.5 text-xs text-ink focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
              >
                <option value="">All States</option>
                <option value="true">Enabled</option>
                <option value="false">Disabled</option>
              </select>
              {hasFilters && (
                <Button variant="ghost" size="xs" onClick={clearFilters}>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear
                </Button>
              )}
            </div>
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={filteredItems}
          isLoading={policiesQuery.isLoading}
          error={policiesQuery.error}
          onRetry={() => policiesQuery.refetch()}
          onRowClick={(policy) => setDetailPolicy(policy)}
          emptyIcon={ShieldCheck}
          emptyTitle="No policies found"
          emptyDescription="Create deterministic ALLOW, DENY, or REQUIRE_APPROVAL rules for registered tools."
          emptyAction={
            canManageConfig ? (
              <Button
                size="sm"
                onClick={() => {
                  setEditingPolicy(null);
                  setFormModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Create Policy
              </Button>
            ) : null
          }
        />

        <Pagination
          page={page}
          pageSize={pageSize}
          total={policiesQuery.data?.total || 0}
          totalPages={policiesQuery.data?.total_pages || 0}
          onPageChange={setPage}
        />
      </Card>

      <PolicyFormModal
        open={formModalOpen}
        onClose={() => {
          setFormModalOpen(false);
          setEditingPolicy(null);
        }}
        initialPolicy={editingPolicy}
        agents={agents}
        tools={tools}
      />

      <Drawer
        open={Boolean(detailPolicy)}
        onClose={() => setDetailPolicy(null)}
        title={detailPolicy?.name || ''}
        subtitle={
          detailPolicy ? `Version v${detailPolicy.version} · Priority ${detailPolicy.priority}` : ''
        }
      >
        {detailPolicy && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={detailPolicy.decision} />
              <StatusBadge value={detailPolicy.enabled ? 'enabled' : 'disabled'} />
            </div>

            {detectBroadPolicyRisks(detailPolicy).length > 0 && (
              <div className="rounded-panel border status-badge-warning p-3">
                <p className="font-semibold">Broad Permission Scope</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {detectBroadPolicyRisks(detailPolicy).map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid gap-4 rounded-panel border border-hairline bg-inset p-4 sm:grid-cols-2">
              <div>
                <span className="text-ink-secondary">Agent Association</span>
                <p className="mt-0.5 font-mono text-ink">
                  {detailPolicy.agent_id
                    ? agentMap.get(detailPolicy.agent_id)?.name || detailPolicy.agent_id
                    : 'Global (All Agents)'}
                </p>
              </div>
              <div>
                <span className="text-ink-secondary">Tool</span>
                <p className="mt-0.5 font-mono text-ink">{detailPolicy.tool_name}</p>
              </div>
              <div>
                <span className="text-ink-secondary">Action Scope</span>
                <p className="mt-0.5 font-mono text-ink">{detailPolicy.action}</p>
              </div>
              <div>
                <span className="text-ink-secondary">Resource Scope</span>
                <p className="mt-0.5 break-all font-mono text-ink">
                  {detailPolicy.resource_scope}
                </p>
              </div>
              <div>
                <span className="text-ink-secondary">Created</span>
                <p className="mt-0.5 tabular-nums text-ink">
                  {formatDateTime(detailPolicy.created_at)}
                </p>
              </div>
              <div>
                <span className="text-ink-secondary">Last Updated</span>
                <p className="mt-0.5 tabular-nums text-ink">
                  {formatDateTime(detailPolicy.updated_at)}
                </p>
              </div>
            </div>

            <div>
              <h4 className="font-semibold text-ink">Decision Reason / Notes</h4>
              <p className="mt-1 text-ink-secondary">
                {detailPolicy.description || 'No rationale recorded.'}
              </p>
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(togglePolicy)}
        onClose={() => setTogglePolicy(null)}
        onConfirm={handleConfirmToggle}
        isLoading={updateMutation.isPending}
        variant={togglePolicy?.enabled ? 'danger' : 'success'}
        title={togglePolicy?.enabled ? 'Disable Policy?' : 'Enable Policy?'}
        confirmLabel={togglePolicy?.enabled ? 'Disable Policy' : 'Enable Policy'}
        message={
          togglePolicy?.enabled
            ? `Disabling "${togglePolicy?.name}" removes it from policy evaluation and increments its version to v${(togglePolicy?.version || 1) + 1}.`
            : `Enabling "${togglePolicy?.name}" activates it immediately in the PolicyEngine.`
        }
      />
    </div>
  );
}
