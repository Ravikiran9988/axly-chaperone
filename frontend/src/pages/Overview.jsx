import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Bot,
  Clock,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDashboardMetrics } from '../hooks/useDashboardMetrics';
import { useHealthQuery, useReadinessQuery } from '../hooks/useHealth';
import { useSuperAdminDashboardQuery } from '../hooks/useRoleDashboards';
import {
  formatNumber,
  formatRelativeTime,
  formatShortTime,
  isExpiredTimestamp,
  shortenId,
} from '../utils/formatters';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Skeleton } from '../components/ui/Skeleton';
import { DecisionBreakdownChart } from '../components/charts/DecisionBreakdownChart';
import { ToolUsageChart } from '../components/charts/ToolUsageChart';
import { SecurityTrendsChart } from '../components/charts/SecurityTrendsChart';
import { ApprovalActivityChart } from '../components/charts/ApprovalActivityChart';

function TelemetryCell({ label, value, sublabel, to, tone = 'neutral' }) {
  const valueToneClass =
    tone === 'success'
      ? '[color:var(--status-allow-fg)]'
      : tone === 'danger'
        ? '[color:var(--status-danger-fg)]'
        : tone === 'warning'
          ? '[color:var(--status-warn-fg)]'
          : 'text-ink';

  const content = (
    <div className="flex h-full min-w-0 flex-col justify-between p-4 transition-colors duration-150 ease-ledger hover:bg-hovertint/50">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
          {label}
        </span>
      </div>
      <div className={`mt-2.5 text-2xl font-semibold tracking-tight tabular-nums ${valueToneClass}`}>
        {formatNumber(value)}
      </div>
      {sublabel && (
        <p className="mt-1.5 text-xs text-ink-secondary">{sublabel}</p>
      )}
    </div>
  );

  return to ? (
    <Link to={to} className="block min-w-0">
      {content}
    </Link>
  ) : (
    <div className="min-w-0">{content}</div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading governance telemetry">
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-panel border border-hairline bg-surface p-5 lg:col-span-4">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="mt-3 h-9 w-20" />
          <Skeleton className="mt-3 h-3.5 w-44" />
        </div>
        <div className="rounded-panel border border-hairline bg-surface p-5 lg:col-span-4">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="mt-4 h-12 w-full" />
        </div>
        <div className="rounded-panel border border-hairline bg-surface p-5 lg:col-span-4">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="mt-4 h-12 w-full" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-px rounded-panel border border-hairline bg-surface p-4 sm:grid-cols-5">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div key={idx} className="p-2">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="mt-3 h-7 w-14" />
            <Skeleton className="mt-2 h-3.5 w-28" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function Overview() {
  const { isSuperAdmin } = useAuth();
  const [autoRefresh, setAutoRefresh] = useState(true);
  const dashboardQuery = useDashboardMetrics({
    refetchInterval: autoRefresh ? 30000 : false,
  });
  const superAdminQuery = useSuperAdminDashboardQuery({
    enabled: isSuperAdmin,
    retry: false,
  });
  const healthQuery = useHealthQuery();
  const readinessQuery = useReadinessQuery();

  const data = dashboardQuery.data;
  const metrics = data?.metrics;
  const windowInfo = data?.auditWindowInfo;
  const lookups = data?.lookups;

  const chartScopeNote = windowInfo
    ? windowInfo.isCompleteHistory
      ? `Based on all ${windowInfo.totalEvents} recorded audit events`
      : `Based on latest ${windowInfo.fetchedEvents} of ${windowInfo.totalEvents} total audit events`
    : undefined;

  const healthBadge = healthQuery.isLoading
    ? { value: 'not_applicable', label: 'CHECKING' }
    : healthQuery.isSuccess && healthQuery.data?.status === 'ok'
      ? { value: 'active', label: 'HEALTHY' }
      : { value: 'failed', label: 'UNREACHABLE' };

  const readinessBadge = readinessQuery.isLoading
    ? { value: 'not_applicable', label: 'CHECKING' }
    : readinessQuery.data?.database === 'connected'
      ? { value: 'verified', label: 'CONNECTED' }
      : { value: 'failed', label: 'UNAVAILABLE' };

  const disabledAgentsCount = metrics
    ? Math.max(0, metrics.registeredAgents - metrics.activeAgents)
    : 0;
  const disabledToolsCount = metrics
    ? Math.max(0, metrics.registeredTools - metrics.enabledTools)
    : 0;

  return (
    <div className="space-y-6">
      {/* Top Control Strip */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <p className="min-w-0 text-sm text-ink-secondary">
          Real-time governance telemetry pulled directly from AXLY Chaperone endpoints.
        </p>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={autoRefresh}
            onClick={() => setAutoRefresh((prev) => !prev)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-control border px-3 text-xs font-medium transition-colors duration-150 ease-ledger ${
              autoRefresh
                ? 'status-badge-success'
                : 'border-strong bg-surface text-ink-secondary hover:bg-hovertint hover:text-ink'
            }`}
          >
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Auto-refresh: {autoRefresh ? '30s' : 'Off'}</span>
          </button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              dashboardQuery.refetch();
              healthQuery.refetch();
              readinessQuery.refetch();
            }}
            isLoading={dashboardQuery.isFetching}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {dashboardQuery.isLoading ? (
        <OverviewSkeleton />
      ) : dashboardQuery.isError ? (
        <ErrorState
          title="Unable to load gateway telemetry"
          error={dashboardQuery.error}
          onRetry={() => dashboardQuery.refetch()}
        />
      ) : (
        <>
          {/* Posture & Capacity Row (Deliberately differentiated hierarchy) */}
          <section
            aria-label="Approval posture, inventory capacity, and readiness"
            className="grid gap-4 md:grid-cols-2 lg:grid-cols-12"
          >
            {/* Priority Action Posture: Pending Approvals */}
            <Link
              to="/approvals"
              className="group min-w-0 lg:col-span-4"
            >
              <Card
                className={`h-full transition-colors duration-150 ease-ledger hover:border-strong ${
                  metrics.pendingApprovals > 0
                    ? '[background-color:var(--status-warn-bg)] [border-color:var(--status-warn-border)]'
                    : ''
                }`}
              >
                <CardContent className="flex h-full flex-col justify-between p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                        Pending Approvals
                      </span>
                      <p className="mt-1 text-xs text-ink-secondary">Awaiting human review</p>
                    </div>
                    <Clock
                      className={`h-4 w-4 shrink-0 ${
                        metrics.pendingApprovals > 0
                          ? '[color:var(--status-warn-fg)]'
                          : 'text-ink-muted'
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="mt-4 flex items-baseline justify-between gap-3">
                    <span
                      className={`text-3xl font-semibold tracking-tight tabular-nums ${
                        metrics.pendingApprovals > 0
                          ? '[color:var(--status-warn-fg)]'
                          : 'text-ink'
                      }`}
                    >
                      {formatNumber(metrics.pendingApprovals)}
                    </span>
                    <span className="text-xs font-medium text-accent-text group-hover:underline">
                      Open queue →
                    </span>
                  </div>
                </CardContent>
              </Card>
            </Link>

            {/* Gateway Inventory Ledger (Agents + Tools consolidated cleanly without card spam) */}
            <Card className="min-w-0 lg:col-span-4">
              <CardContent className="flex h-full flex-col justify-between divide-y divide-[var(--border-subtle)] p-0">
                <div className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Bot className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                    <div className="min-w-0">
                      <Link
                        to="/agents"
                        className="block truncate text-xs font-semibold uppercase tracking-wider text-ink hover:underline"
                      >
                        Registered Agents
                      </Link>
                      <p className="text-xs text-ink-secondary tabular-nums">
                        <Link to="/agents?status=active" className="text-accent-text hover:underline">
                          Active Agents
                        </Link>
                        : {formatNumber(metrics.activeAgents)} · {formatNumber(disabledAgentsCount)} disabled
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <span className="text-xl font-semibold text-ink">
                      {formatNumber(metrics.registeredAgents)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Wrench className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                    <div className="min-w-0">
                      <Link
                        to="/tools"
                        className="block truncate text-xs font-semibold uppercase tracking-wider text-ink hover:underline"
                      >
                        Registered Tools
                      </Link>
                      <p className="text-xs text-ink-secondary tabular-nums">
                        <Link to="/tools" className="text-accent-text hover:underline">
                          Enabled Tools
                        </Link>
                        : {formatNumber(metrics.enabledTools)} · {formatNumber(disabledToolsCount)} disabled
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <span className="text-xl font-semibold text-ink">
                      {formatNumber(metrics.registeredTools)}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* System Health Status */}
            <Card className="min-w-0 md:col-span-2 lg:col-span-4">
              <CardHeader className="py-3">
                <div className="min-w-0">
                  <CardTitle>System Health Status</CardTitle>
                  <CardDescription>Live API &amp; database readiness probes</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5 py-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-secondary">Gateway API (/health)</span>
                  <StatusBadge value={healthBadge.value} labelOverride={healthBadge.label} />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-secondary">Database (/ready)</span>
                  <StatusBadge value={readinessBadge.value} labelOverride={readinessBadge.label} />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-secondary">Service Version</span>
                  <span className="font-mono font-medium text-ink">
                    {healthQuery.data?.version ? `v${healthQuery.data.version}` : '—'}
                  </span>
                </div>
              </CardContent>
            </Card>
          </section>

          {/* Architectural Enforcement & Verification Strip */}
          <section
            aria-label="Key governance metrics"
            className="overflow-hidden rounded-panel border border-hairline bg-surface"
          >
            <div className="grid grid-cols-1 divide-y divide-[var(--border-subtle)] md:grid-cols-5 md:divide-x md:divide-y-0">
              <TelemetryCell
                label="Requests Evaluated"
                value={metrics.requestsEvaluated}
                sublabel={
                  metrics.requestsEvaluatedIsExactFlows
                    ? `Unique flows (${formatNumber(metrics.totalAuditEvents)} audit events)`
                    : 'Total audit trail records'
                }
                to="/audit-logs"
              />
              <TelemetryCell
                label="Allowed Requests"
                value={metrics.allowedRequests}
                sublabel={
                  metrics.requestsEvaluatedIsExactFlows
                    ? 'Unique allowed flows'
                    : 'Allow decision events'
                }
                tone="success"
                to="/audit-logs?decision=allow"
              />
              <TelemetryCell
                label="Blocked Requests"
                value={metrics.blockedRequests}
                sublabel={
                  metrics.requestsEvaluatedIsExactFlows
                    ? 'Unique denied/blocked flows'
                    : 'Deny decision events'
                }
                tone={metrics.blockedRequests > 0 ? 'danger' : 'neutral'}
                to="/security-events?decision=deny"
              />
              <TelemetryCell
                label="Verified Executions"
                value={metrics.verifiedExecutions}
                sublabel="Independently state-confirmed"
                tone="success"
                to="/audit-logs?event_type=verification_completed"
              />
              <TelemetryCell
                label="Failed Verifications"
                value={metrics.failedVerifications}
                sublabel="State verification mismatches"
                tone={metrics.failedVerifications > 0 ? 'danger' : 'neutral'}
                to="/security-events?verification_status=failed"
              />
            </div>
          </section>

          {/* Telemetry Charts */}
          <section aria-label="Telemetry charts" className="grid gap-6 lg:grid-cols-2">
            <DecisionBreakdownChart
              data={data.charts.decisionBreakdown}
              isLoading={dashboardQuery.isLoading}
            />
            <ToolUsageChart
              data={data.charts.toolUsage}
              isLoading={dashboardQuery.isLoading}
              scopeLabel={chartScopeNote}
            />
            <SecurityTrendsChart
              data={data.charts.securityTrends}
              isLoading={dashboardQuery.isLoading}
              scopeLabel={chartScopeNote}
            />
            <ApprovalActivityChart
              data={data.charts.approvalActivity}
              isLoading={dashboardQuery.isLoading}
            />
          </section>

          {/* Operational Queues (min-w-0 on every grid child prevents 360px horizontal overflow) */}
          <section
            aria-label="Operational queues and recent activity"
            className="grid gap-6 lg:grid-cols-3"
          >
            {/* Pending Approvals */}
            <Card className="min-w-0">
              <CardHeader>
                <div className="min-w-0">
                  <CardTitle>Pending Approvals</CardTitle>
                  <CardDescription>Human review required before execution</CardDescription>
                </div>
                <Link
                  to="/approvals"
                  className="shrink-0 text-xs font-medium text-accent-text hover:underline"
                >
                  View all
                </Link>
              </CardHeader>
              <CardContent className="min-w-0 p-0">
                {data.feeds.pendingApprovals.length === 0 ? (
                  <EmptyState
                    icon={Clock}
                    title="Queue clear"
                    description="No pending approval requests require action."
                    className="py-8"
                  />
                ) : (
                  <ul className="divide-y divide-[var(--border-subtle)]">
                    {data.feeds.pendingApprovals.slice(0, 5).map((item) => {
                      const agent = lookups?.agentsById?.get(item.agent_id);
                      const isExpired = isExpiredTimestamp(item.expires_at);
                      return (
                        <li key={item.id} className="min-w-0 px-5 py-3.5">
                          <div className="flex min-w-0 items-center justify-between gap-2">
                            <span className="truncate text-[13px] font-semibold text-ink">
                              {agent?.name || shortenId(item.agent_id)}
                            </span>
                            <StatusBadge value={isExpired ? 'expired' : item.status} />
                          </div>
                          <div className="mt-1.5 flex min-w-0 items-center justify-between gap-2 font-mono text-xs text-ink-secondary">
                            <span className="min-w-0 flex-1 truncate">
                              {item.tool_name} · {item.action} → {item.resource}
                            </span>
                            <span
                              className={`shrink-0 tabular-nums ${
                                isExpired ? '[color:var(--status-danger-fg)]' : 'text-ink-muted'
                              }`}
                            >
                              {formatRelativeTime(item.expires_at)}
                            </span>
                          </div>
                          <div className="mt-2">
                            <Link
                              to={`/approvals?highlight=${item.id}`}
                              className="inline-block text-xs font-medium text-accent-text hover:underline"
                            >
                              Review request →
                            </Link>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* Recent Security Events */}
            <Card className="min-w-0">
              <CardHeader>
                <div className="min-w-0">
                  <CardTitle>Recent Security Events</CardTitle>
                  <CardDescription>Denied, blocked, auth, and approval triggers</CardDescription>
                </div>
                <Link
                  to="/security-events"
                  className="shrink-0 text-xs font-medium text-accent-text hover:underline"
                >
                  View all
                </Link>
              </CardHeader>
              <CardContent className="min-w-0 p-0">
                {data.feeds.recentSecurityEvents.length === 0 ? (
                  <EmptyState
                    icon={ShieldAlert}
                    title="No security events"
                    description="Denied or high-risk security events will appear here."
                    className="py-8"
                  />
                ) : (
                  <ul className="divide-y divide-[var(--border-subtle)]">
                    {data.feeds.recentSecurityEvents.slice(0, 5).map((ev) => (
                      <li key={ev.id} className="min-w-0 px-5 py-3.5">
                        <div className="flex min-w-0 items-center justify-between gap-2">
                          <StatusBadge value={ev.decision} />
                          <span className="shrink-0 text-xs tabular-nums text-ink-secondary">
                            {formatShortTime(ev.created_at)}
                          </span>
                        </div>
                        <p className="mt-1.5 truncate font-mono text-xs text-ink">
                          {ev.tool_name}.{ev.action} ({ev.resource})
                        </p>
                        <p className="mt-0.5 truncate text-xs text-ink-secondary">
                          {ev.reason}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* Recent Executions */}
            <Card className="min-w-0">
              <CardHeader>
                <div className="min-w-0">
                  <CardTitle>Recent Executions</CardTitle>
                  <CardDescription>Latest adapter runs and verifications</CardDescription>
                </div>
                <Link
                  to="/audit-logs"
                  className="shrink-0 text-xs font-medium text-accent-text hover:underline"
                >
                  Audit Explorer
                </Link>
              </CardHeader>
              <CardContent className="min-w-0 p-0">
                {data.feeds.recentExecutions.length === 0 ? (
                  <EmptyState
                    icon={Wrench}
                    title="No executions recorded"
                    description="Completed and verified tool executions will appear here."
                    className="py-8"
                  />
                ) : (
                  <ul className="divide-y divide-[var(--border-subtle)]">
                    {data.feeds.recentExecutions.slice(0, 5).map((ev) => (
                      <li key={ev.id} className="min-w-0 px-5 py-3.5">
                        <div className="flex min-w-0 items-center justify-between gap-2">
                          <span className="min-w-0 flex-1 truncate font-mono text-xs font-medium text-ink">
                            {ev.tool_name}.{ev.action}
                          </span>
                          <StatusBadge value={ev.verification_status} />
                        </div>
                        <div className="mt-1.5 flex min-w-0 items-center justify-between gap-2 text-xs text-ink-secondary">
                          <span className="min-w-0 flex-1 truncate font-mono">{ev.resource}</span>
                          <span className="shrink-0 tabular-nums">
                            {formatShortTime(ev.created_at)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </section>

          {isSuperAdmin &&
            superAdminQuery.isSuccess &&
            superAdminQuery.data?.admin_summary &&
            superAdminQuery.data?.security_settings && (
            <section
              aria-label="Super Admin Governance Summary"
              className="grid gap-4 md:grid-cols-2 lg:grid-cols-3"
            >
              <Card className="min-w-0">
                <CardHeader className="py-3">
                  <div>
                    <CardTitle>Administrator Governance</CardTitle>
                    <CardDescription>RBAC accounts &amp; active sessions</CardDescription>
                  </div>
                  <Link
                    to="/admin/users"
                    className="shrink-0 text-xs font-medium text-accent-text hover:underline"
                  >
                    Manage Users
                  </Link>
                </CardHeader>
                <CardContent className="space-y-2 py-3 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-ink-secondary">Active Super Admins</span>
                    <span className="font-mono font-medium text-ink">
                      {superAdminQuery.data.admin_summary.active_super_admins}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink-secondary">Active Normal Admins</span>
                    <span className="font-mono font-medium text-ink">
                      {superAdminQuery.data.admin_summary.active_normal_admins}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink-secondary">Active Sessions / Disabled Users</span>
                    <span className="font-mono font-medium text-ink">
                      {superAdminQuery.data.admin_summary.active_sessions} /{' '}
                      {superAdminQuery.data.admin_summary.disabled_users}
                    </span>
                  </div>
                </CardContent>
              </Card>

              <Card className="min-w-0">
                <CardHeader className="py-3">
                  <div>
                    <CardTitle>Global Security Posture</CardTitle>
                    <CardDescription>Policy TTL, CSRF, and evaluation limits</CardDescription>
                  </div>
                  <Link
                    to="/security-settings"
                    className="shrink-0 text-xs font-medium text-accent-text hover:underline"
                  >
                    Security Settings
                  </Link>
                </CardHeader>
                <CardContent className="space-y-2 py-3 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-ink-secondary">Approval TTL / Session TTL</span>
                    <span className="font-mono font-medium text-ink">
                      {superAdminQuery.data.security_settings.approval_ttl_seconds}s /{' '}
                      {superAdminQuery.data.security_settings.admin_session_ttl_seconds}s
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink-secondary">CSRF &amp; Audit Chain</span>
                    <span className="font-mono font-medium text-ink">
                      {superAdminQuery.data.security_settings.csrf_enforced ? 'Enforced' : 'Off'} /{' '}
                      {superAdminQuery.data.security_settings.audit_append_only
                        ? 'Append-Only'
                        : 'Mutable'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink-secondary">API Key Pepper</span>
                    <span className="font-mono font-medium text-ink">
                      {superAdminQuery.data.security_settings.pepper_configured
                        ? 'Configured'
                        : 'Unset'}
                    </span>
                  </div>
                </CardContent>
              </Card>

              <Card className="min-w-0 md:col-span-2 lg:col-span-1">
                <CardHeader className="py-3">
                  <div>
                    <CardTitle>Phase 1 Security Evaluation</CardTitle>
                    <CardDescription>Latest isolated dynamic benchmark run</CardDescription>
                  </div>
                  <Link
                    to="/evaluation"
                    className="shrink-0 text-xs font-medium text-accent-text hover:underline"
                  >
                    Open Evaluation
                  </Link>
                </CardHeader>
                <CardContent className="space-y-2 py-3 text-xs tabular-nums">
                  {superAdminQuery.data.latest_evaluation ? (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-ink-secondary">Attack Block Rate</span>
                        <span className="font-mono font-semibold text-ink">
                          {(
                            superAdminQuery.data.latest_evaluation.attack_block_rate * 100
                          ).toFixed(1)}
                          %
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-ink-secondary">Approval Gate / False Deny</span>
                        <span className="font-mono font-medium text-ink">
                          {(
                            superAdminQuery.data.latest_evaluation.approval_enforcement_rate * 100
                          ).toFixed(1)}
                          % /{' '}
                          {(superAdminQuery.data.latest_evaluation.false_deny_rate * 100).toFixed(
                            1
                          )}
                          %
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-ink-secondary">Scenarios / Seed</span>
                        <span className="font-mono font-medium text-ink">
                          {superAdminQuery.data.latest_evaluation.total_scenarios} /{' '}
                          {superAdminQuery.data.latest_evaluation.seed}
                        </span>
                      </div>
                    </>
                  ) : (
                    <p className="text-ink-secondary">
                      No isolated Phase 1 benchmark run completed yet. Launch one from Security
                      Evaluation.
                    </p>
                  )}
                </CardContent>
              </Card>
            </section>
          )}
        </>
      )}
    </div>
  );
}
