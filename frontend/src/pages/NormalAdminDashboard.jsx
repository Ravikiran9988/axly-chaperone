import { Link } from 'react-router-dom';
import {
  Activity,
  Bot,
  CheckSquare,
  FileText,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Wrench,
} from 'lucide-react';
import { useNormalAdminDashboardQuery } from '../hooks/useRoleDashboards';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ErrorState } from '../components/ui/ErrorState';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { formatDateTime } from '../utils/formatters';
import { ROLE_LABELS } from '../utils/rbac';

const RUNTIME_MODE_BADGE = {
  functional: { tone: 'success', label: 'Functional' },
  controlled_demo: { tone: 'info', label: 'Controlled Demo' },
  mock_only: { tone: 'warning', label: 'Local Mock Only' },
  registered: { tone: 'neutral', label: 'Registered' },
};

export function NormalAdminDashboard() {
  const query = useNormalAdminDashboardQuery();
  const data = query.data;

  if (query.isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (query.isError) {
    return <ErrorState error={query.error} onRetry={query.refetch} />;
  }

  const health = data?.operational_health;
  const caps = data?.permitted_capabilities;
  const summary = data?.operational_summary;
  const settingsInfo = data?.permitted_settings;
  const tools = data?.available_mcp_tools || [];
  const approvals = data?.recent_approvals || [];
  const activity = data?.recent_activity || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-secondary">
          Operational console for MCP tool workflows, approval reviews, and authorized audit trails.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => query.refetch()} isLoading={query.isFetching}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          <Link
            to="/playground"
            className="inline-flex h-8 items-center gap-1.5 rounded-control bg-accent px-3 text-xs font-medium text-accent-ink transition-colors duration-150 hover:bg-accent-hover"
          >
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
            Open Agent Playground
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
              <span>Operational Health</span>
              <Activity className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            </div>
            <div className="mt-2 flex items-center gap-2">
              <Badge tone={health?.status === 'ok' && health?.database === 'connected' ? 'success' : 'warning'}>
                {health?.database === 'connected' ? 'Database Connected' : 'Degraded'}
              </Badge>
            </div>
            <p className="mt-1.5 text-xs text-ink-secondary tabular-nums">
              {health?.service || 'AXLY Chaperone'} · v{health?.version || '0.1.0'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
              <span>Pending Approvals</span>
              <CheckSquare className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-ink tabular-nums">
              {summary?.pending_approvals ?? 0}
            </p>
            <p className="mt-1 text-xs text-ink-secondary tabular-nums">
              {summary?.processed_approvals ?? 0} processed historically
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
              <span>Available MCP Tools</span>
              <Wrench className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-ink tabular-nums">
              {summary?.enabled_tools ?? tools.length}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">Enabled under active policy checks</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
              <span>Active Agents</span>
              <Bot className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-ink tabular-nums">
              {summary?.active_agents ?? 0}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              Scope: {ROLE_LABELS[caps?.role] || 'Normal Admin'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Split: MCP Tools + Approval Queue */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="min-w-0 lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Available MCP Tools &amp; Runtime Scope</CardTitle>
              <CardDescription>
                Permitted tools governed by the policy engine and execution verification layer.
              </CardDescription>
            </div>
            <Link to="/tools" className="text-xs font-medium text-accent-text hover:underline">
              Inspect tools
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-[var(--border-subtle)]">
              {tools.length === 0 ? (
                <p className="p-5 text-sm text-ink-secondary">No enabled tools currently available.</p>
              ) : (
                tools.map((tool) => {
                  const modeInfo = RUNTIME_MODE_BADGE[tool.runtime_mode] || RUNTIME_MODE_BADGE.registered;
                  return (
                    <div
                      key={tool.name}
                      className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-medium text-ink">{tool.name}</span>
                          <Badge tone={modeInfo.tone}>{modeInfo.label}</Badge>
                          <StatusBadge value={tool.risk_level} />
                        </div>
                        <p className="mt-1 text-xs text-ink-secondary">{tool.summary}</p>
                      </div>
                      <Link
                        to="/playground"
                        className="shrink-0 text-xs font-medium text-accent-text hover:underline"
                      >
                        Run in Playground
                      </Link>
                    </div>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Approval Queue</CardTitle>
              <CardDescription>Recent human-in-the-loop tool execution requests.</CardDescription>
            </div>
            <Link to="/approvals" className="text-xs font-medium text-accent-text hover:underline">
              Process queue
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-[var(--border-subtle)]">
              {approvals.length === 0 ? (
                <p className="p-5 text-sm text-ink-secondary">No approval requests queued.</p>
              ) : (
                approvals.map((item) => (
                  <Link
                    key={item.id}
                    to={`/approvals?highlight=${item.id}`}
                    className="flex items-center justify-between gap-3 px-5 py-3 transition-colors duration-150 hover:bg-hovertint/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-medium text-ink">
                        {item.tool_name} · {item.action}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-xs text-ink-secondary">
                        {item.resource}
                      </p>
                    </div>
                    <StatusBadge value={item.status} />
                  </Link>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Split: Scoped Audit + Operational Settings */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="min-w-0 lg:col-span-8">
          <CardHeader>
            <div>
              <CardTitle>Recent Authorized Activity</CardTitle>
              <CardDescription>
                Operational gateway and approval events within your role authorization scope.
              </CardDescription>
            </div>
            <Link to="/audit-logs" className="text-xs font-medium text-accent-text hover:underline">
              View scoped logs
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-hairline bg-rail text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                    <th className="px-4 py-2.5">Tool &amp; Action</th>
                    <th className="px-4 py-2.5">Resource</th>
                    <th className="px-4 py-2.5">Decision</th>
                    <th className="px-4 py-2.5">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {activity.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-5 text-center text-xs text-ink-secondary">
                        No recent authorized activity recorded.
                      </td>
                    </tr>
                  ) : (
                    activity.map((ev) => (
                      <tr key={ev.id} className="hover:bg-hovertint/50">
                        <td className="px-4 py-2.5 font-mono text-xs text-ink">
                          {ev.tool_name} · {ev.action}
                        </td>
                        <td className="max-w-[240px] truncate px-4 py-2.5 font-mono text-xs text-ink-secondary">
                          {ev.resource}
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusBadge value={ev.decision} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-xs text-ink-secondary tabular-nums">
                          {formatDateTime(ev.created_at)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-4">
          <CardHeader>
            <div>
              <CardTitle>Permitted Settings &amp; Scope</CardTitle>
              <CardDescription>Server-enforced operational governance boundaries.</CardDescription>
            </div>
            <ShieldCheck className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <span className="text-ink-secondary">Approval Window TTL</span>
              <span className="font-mono font-medium text-ink tabular-nums">
                {`${settingsInfo?.approval_ttl_seconds ?? 900}s (${Math.round((settingsInfo?.approval_ttl_seconds ?? 900) / 60)} min)`}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <span className="text-ink-secondary">High-Risk Approval Gate</span>
              <Badge tone={settingsInfo?.require_approval_for_high_risk ? 'success' : 'neutral'}>
                {settingsInfo?.require_approval_for_high_risk ? 'Required' : 'Policy Defined'}
              </Badge>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <span className="text-ink-secondary">Approve Requests</span>
              <Badge tone={caps?.can_process_approvals ? 'success' : 'neutral'}>
                {caps?.can_process_approvals ? 'Permitted' : 'Denied'}
              </Badge>
            </div>
            <div className="flex items-center justify-between pb-1">
              <span className="text-ink-secondary">Execute Permitted Tools</span>
              <Badge tone={caps?.can_execute_tools ? 'success' : 'neutral'}>
                {caps?.can_execute_tools ? 'Permitted' : 'Denied'}
              </Badge>
            </div>
            <p className="rounded-control bg-inset p-3 text-xs text-ink-secondary">
              Administrator management, global security configuration, and Phase 1 security evaluations require Super Admin authorization.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
