import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Info,
  Plus,
  Power,
  Search,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import { useToolsQuery, useUpdateToolMutation } from '../hooks/useTools';
import { usePoliciesQuery } from '../hooks/usePolicies';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getToolExecutionCapabilities } from '../utils/toolCapabilities';
import { formatDateTime } from '../utils/formatters';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Pagination } from '../components/ui/Pagination';
import { Drawer } from '../components/ui/Drawer';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { ErrorState } from '../components/ui/ErrorState';
import { Skeleton } from '../components/ui/Skeleton';
import { DataTable } from '../components/tables/DataTable';
import { ToolFormModal } from '../components/forms/ToolFormModal';

export function Tools() {
  const { canManageConfig, user } = useAuth();
  const toast = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [enabledFilter, setEnabledFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingTool, setEditingTool] = useState(null);
  const [detailTool, setDetailTool] = useState(null);
  const [toggleTool, setToggleTool] = useState(null);

  const toolsQuery = useToolsQuery({
    page,
    page_size: pageSize,
    category: categoryFilter || undefined,
    risk_level: riskFilter || undefined,
    enabled: enabledFilter === '' ? undefined : enabledFilter === 'true',
  });
  const detailPoliciesQuery = usePoliciesQuery(
    { tool_name: detailTool?.name, page: 1, page_size: 20 },
    { enabled: Boolean(detailTool) }
  );
  const updateMutation = useUpdateToolMutation();

  const items = toolsQuery.data?.items || [];
  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
    );
  }, [items, searchTerm]);

  const executableCount = items.filter(
    (t) => getToolExecutionCapabilities(t).executionState === 'executable'
  ).length;
  const evalOnlyCount = items.filter(
    (t) => getToolExecutionCapabilities(t).executionState === 'evaluation_only'
  ).length;

  const handleConfirmToggle = async () => {
    if (!toggleTool) return;
    const nextEnabled = !toggleTool.enabled;
    try {
      await updateMutation.mutateAsync({
        toolName: toggleTool.name,
        payload: { enabled: nextEnabled },
      });
      toast.success(
        nextEnabled ? 'Tool enabled' : 'Tool disabled',
        `Tool "${toggleTool.name}" is now ${nextEnabled ? 'enabled' : 'disabled'}.`
      );
      setToggleTool(null);
    } catch (err) {
      toast.error('Failed to update tool', err.message);
    }
  };

  const hasFilters = Boolean(searchTerm || categoryFilter || riskFilter || enabledFilter);
  const clearFilters = () => {
    setSearchTerm('');
    setCategoryFilter('');
    setRiskFilter('');
    setEnabledFilter('');
    setPage(1);
  };

  const columns = [
    {
      key: 'name',
      header: 'Tool · Category',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (tool) => (
        <div className="max-w-[230px] space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDetailTool(tool);
              }}
              className="font-mono text-xs font-semibold text-ink hover:text-accent-text hover:underline"
            >
              {tool.name}
            </button>
            <span className="rounded-control border border-hairline bg-inset px-1.5 py-0.5 font-mono text-xs text-ink-secondary">
              {tool.category}
            </span>
          </div>
          <p className="truncate text-xs text-ink-secondary" title={tool.description}>
            {tool.description}
          </p>
        </div>
      ),
    },
    {
      key: 'risk_mode',
      header: 'Risk · Execution',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (tool) => {
        const cap = getToolExecutionCapabilities(tool);
        return (
          <div className="flex flex-col items-start gap-1">
            <StatusBadge value={tool.risk_level} />
            {cap.executionState === 'executable' ? (
              <Badge tone="success">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Executable Adapter
              </Badge>
            ) : cap.executionState === 'adapter_disabled' ? (
              <Badge tone="warning">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                Adapter Disabled
              </Badge>
            ) : (
              <Badge tone="neutral">
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
                Evaluation Only
              </Badge>
            )}
          </div>
        );
      },
    },
    {
      key: 'supported_actions',
      header: 'Supported Actions',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (tool) => {
        const cap = getToolExecutionCapabilities(tool);
        if (!cap.supportedActions.length) {
          return <span className="text-xs text-ink-muted">No runtime adapter</span>;
        }
        return (
          <div className="flex max-w-[180px] flex-wrap gap-1">
            {cap.supportedActions.map((act) => (
              <code
                key={act}
                className="rounded-control border border-hairline bg-inset px-1.5 py-0.5 font-mono text-xs text-ink"
              >
                {act}
              </code>
            ))}
          </div>
        );
      },
    },
    {
      key: 'enabled',
      header: 'Status',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (tool) => <StatusBadge value={tool.enabled ? 'enabled' : 'disabled'} />,
    },
    ...(canManageConfig
      ? [
          {
            key: 'actions',
            header: 'Actions',
            headerClassName: 'px-3 text-right',
            cellClassName: 'px-3 text-right',
            render: (tool) => (
              <div className="flex items-center justify-end gap-1.5">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setEditingTool(tool);
                    setFormModalOpen(true);
                  }}
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </Button>
                <Button variant="outline" size="xs" onClick={() => setToggleTool(tool)}>
                  <Power className="h-3.5 w-3.5" aria-hidden="true" />
                  {tool.enabled ? 'Disable' : 'Enable'}
                </Button>
              </div>
            ),
          },
        ]
      : []),
  ];

  const detailCap = detailTool ? getToolExecutionCapabilities(detailTool) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <p className="text-sm text-ink-secondary">
          Distinguishes tools backed by controlled Phase 2 execution adapters from policy-evaluation-only registry entries.
        </p>
        {canManageConfig && (
          <Button
            className="shrink-0"
            onClick={() => {
              setEditingTool(null);
              setFormModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Register Tool
          </Button>
        )}
      </div>

      {/* Consolidated Summary Distinction Ledger */}
      <div className="overflow-hidden rounded-panel border border-hairline bg-surface">
        <div className="grid divide-y divide-[var(--border-subtle)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
              Registered in Registry
            </p>
            <p className="mt-1.5 text-xl font-semibold tabular-nums text-ink">
              {toolsQuery.data?.total ?? 0}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
              Executable Adapters (Active)
            </p>
            <p className="mt-1.5 text-xl font-semibold tabular-nums [color:var(--status-allow-fg)]">
              {executableCount}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
              Policy-Evaluation Only (Page)
            </p>
            <p className="mt-1.5 text-xl font-semibold tabular-nums text-ink">
              {evalOnlyCount}
            </p>
          </div>
        </div>
      </div>

      {!canManageConfig && (
        <div className="rounded-panel border border-hairline bg-inset px-4 py-2.5 text-xs text-ink-secondary">
          Read-only view for role <code className="font-mono text-ink">{user?.role}</code>. Tool modifications require <code className="font-mono text-ink">super_admin</code>.
        </div>
      )}

      <Card className="min-w-0">
        <div className="flex flex-col gap-3 border-b border-hairline bg-rail/40 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-xs">
            <Search
              className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search tools by name or description..."
              aria-label="Search tools"
              className="h-8 w-full rounded-control border border-strong bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Category filter..."
              aria-label="Filter by category"
              className="h-8 w-36 rounded-control border border-strong bg-surface px-2.5 text-xs text-ink placeholder:text-ink-muted focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            />
            <select
              aria-label="Filter by risk level"
              value={riskFilter}
              onChange={(e) => {
                setRiskFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-control border border-strong bg-surface px-2.5 text-xs text-ink focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            >
              <option value="">All Risk Levels</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <select
              aria-label="Filter by enabled status"
              value={enabledFilter}
              onChange={(e) => {
                setEnabledFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-control border border-strong bg-surface px-2.5 text-xs text-ink focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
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

        <DataTable
          columns={columns}
          rows={filteredItems}
          isLoading={toolsQuery.isLoading}
          error={toolsQuery.error}
          onRetry={() => toolsQuery.refetch()}
          onRowClick={(tool) => setDetailTool(tool)}
          emptyIcon={Wrench}
          emptyTitle="No tools registered"
          emptyDescription="Register a tool definition (e.g. file_tool, email_tool, database_tool) to govern agent access."
        />

        <Pagination
          page={page}
          pageSize={pageSize}
          total={toolsQuery.data?.total || 0}
          totalPages={toolsQuery.data?.total_pages || 0}
          onPageChange={setPage}
        />
      </Card>

      <ToolFormModal
        open={formModalOpen}
        onClose={() => {
          setFormModalOpen(false);
          setEditingTool(null);
        }}
        initialTool={editingTool}
      />

      <Drawer
        open={Boolean(detailTool)}
        onClose={() => setDetailTool(null)}
        title={detailTool?.name || ''}
        subtitle={detailTool ? `${detailTool.category} · ${detailCap?.executionLabel}` : ''}
      >
        {detailTool && detailCap && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={detailTool.enabled ? 'enabled' : 'disabled'} />
              <StatusBadge value={detailTool.risk_level} />
              <Badge tone={detailCap.hasAdapter ? 'success' : 'neutral'}>
                {detailCap.executionLabel}
              </Badge>
            </div>

            <div>
              <h4 className="font-semibold text-ink">Description</h4>
              <p className="mt-1 text-ink-secondary">{detailTool.description}</p>
            </div>

            {detailCap.spec ? (
              <div className="space-y-3 rounded-panel border border-hairline bg-inset p-4">
                <h4 className="font-semibold text-ink">
                  Controlled Adapter Capabilities ({detailCap.spec.adapterClass})
                </h4>
                <div>
                  <span className="text-ink-secondary">Supported Actions:</span>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {detailCap.supportedActions.map((act) => (
                      <code
                        key={act}
                        className="rounded-control border border-hairline bg-surface px-2 py-0.5 font-mono text-xs text-ink"
                      >
                        {act}
                      </code>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="text-ink-secondary">Execution Boundary:</span>
                  <p className="mt-0.5 text-ink">{detailCap.spec.runtimeBoundary}</p>
                </div>
                <div>
                  <span className="text-ink-secondary">Independent Verification:</span>
                  <p className="mt-0.5 text-ink">{detailCap.spec.verificationMethod}</p>
                </div>
              </div>
            ) : (
              <div className="rounded-panel border border-hairline bg-inset p-4 text-ink-secondary">
                <p className="font-semibold text-ink">Policy Evaluation Only</p>
                <p className="mt-1">
                  No controlled Phase 2 execution adapter is registered in{' '}
                  <code>AdapterRegistry</code> for <code>{detailTool.name}</code>. Requests can be
                  evaluated via <code>/api/v1/gateway/evaluate</code>, while execution dispatch will
                  safely fail closed.
                </p>
              </div>
            )}

            <div className="grid gap-3 border-t border-hairline pt-4 sm:grid-cols-2">
              <div>
                <span className="text-ink-secondary">Created At</span>
                <p className="mt-0.5 tabular-nums text-ink">{formatDateTime(detailTool.created_at)}</p>
              </div>
              <div>
                <span className="text-ink-secondary">Updated At</span>
                <p className="mt-0.5 tabular-nums text-ink">{formatDateTime(detailTool.updated_at)}</p>
              </div>
            </div>

            <div className="border-t border-hairline pt-4">
              <h4 className="font-semibold text-ink">
                Policies Referencing {detailTool.name}
              </h4>
              <div className="mt-2 space-y-2">
                {detailPoliciesQuery.isLoading ? (
                  <div className="space-y-2" aria-busy="true">
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-12 w-full" />
                  </div>
                ) : detailPoliciesQuery.isError ? (
                  <ErrorState
                    title="Unable to load linked policies"
                    error={detailPoliciesQuery.error}
                    onRetry={() => detailPoliciesQuery.refetch()}
                  />
                ) : (detailPoliciesQuery.data?.items || []).length === 0 ? (
                  <p className="text-ink-secondary">No policies reference this tool yet.</p>
                ) : (
                  detailPoliciesQuery.data.items.map((pol) => (
                    <div
                      key={pol.id}
                      className="flex items-center justify-between gap-2 rounded-control border border-hairline bg-surface px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{pol.name}</p>
                        <p className="truncate font-mono text-xs text-ink-secondary">
                          {pol.action} · {pol.resource_scope}
                        </p>
                      </div>
                      <StatusBadge value={pol.decision} />
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(toggleTool)}
        onClose={() => setToggleTool(null)}
        onConfirm={handleConfirmToggle}
        isLoading={updateMutation.isPending}
        variant={toggleTool?.enabled ? 'danger' : 'success'}
        title={toggleTool?.enabled ? 'Disable Tool?' : 'Enable Tool?'}
        confirmLabel={toggleTool?.enabled ? 'Disable Tool' : 'Enable Tool'}
        message={
          toggleTool?.enabled
            ? `Disabling "${toggleTool?.name}" causes all gateway evaluation, execution, and pending pre-execution checks for this tool to return DENY.`
            : `Enabling "${toggleTool?.name}" permits policy evaluation and execution according to active policies.`
        }
      />
    </div>
  );
}
