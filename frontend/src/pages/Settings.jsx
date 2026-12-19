import { Activity, Database, Info, Moon, RefreshCw, Shield, Sun, Terminal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useHealthQuery, useReadinessQuery } from '../hooks/useHealth';
import { API_BASE_URL, API_TIMEOUT_MS } from '../services/api';
import { formatDateTime } from '../utils/formatters';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ErrorState } from '../components/ui/ErrorState';
import { Skeleton } from '../components/ui/Skeleton';

export function Settings() {
  const { user, isSuperAdmin } = useAuth();
  const { theme, setTheme } = useTheme();
  const healthQuery = useHealthQuery();
  const readinessQuery = useReadinessQuery();

  const apiUp = healthQuery.isSuccess && healthQuery.data?.status === 'ok';
  const dbReady = readinessQuery.isSuccess && readinessQuery.data?.database === 'connected';
  const probesLoading = healthQuery.isLoading || readinessQuery.isLoading;
  const bothProbesFailed = healthQuery.isError && readinessQuery.isError;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-secondary">
          Operational diagnostics and client console configuration. Environment secrets and credentials are never exposed.
        </p>
        {isSuperAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/security-settings"
              className="inline-flex h-8 items-center rounded-control border border-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-hovertint"
            >
              Global Security Settings
            </Link>
            <Link
              to="/admin/users"
              className="inline-flex h-8 items-center rounded-control border border-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-hovertint"
            >
              Admin &amp; Sessions
            </Link>
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* System Health */}
        <Card className="min-w-0">
          <CardHeader>
            <div className="min-w-0">
              <CardTitle>Backend Health &amp; Readiness</CardTitle>
              <CardDescription>Live telemetry from /health and /ready endpoints</CardDescription>
            </div>
            <Button
              variant="outline"
              size="xs"
              onClick={() => {
                healthQuery.refetch();
                readinessQuery.refetch();
              }}
              isLoading={healthQuery.isFetching || readinessQuery.isFetching}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Probe
            </Button>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            {probesLoading ? (
              <div aria-busy="true" aria-label="Checking backend health">
                <Skeleton className="h-28 w-full" />
              </div>
            ) : bothProbesFailed ? (
              <ErrorState
                title="Unable to reach backend health probes"
                error={healthQuery.error || readinessQuery.error}
                onRetry={() => {
                  healthQuery.refetch();
                  readinessQuery.refetch();
                }}
              />
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="flex items-center gap-2 text-ink-secondary">
                    <Activity className="h-4 w-4 shrink-0" aria-hidden="true" />
                    API Connection (/health)
                  </span>
                  <StatusBadge
                    value={apiUp ? 'active' : 'failed'}
                    labelOverride={apiUp ? `CONNECTED (${healthQuery.data.latencyMs}ms)` : 'UNREACHABLE'}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="flex items-center gap-2 text-ink-secondary">
                    <Database className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Database Readiness (/ready)
                  </span>
                  <StatusBadge
                    value={dbReady ? 'verified' : 'failed'}
                    labelOverride={
                      readinessQuery.data?.database
                        ? readinessQuery.data.database.toUpperCase()
                        : 'UNAVAILABLE'
                    }
                  />
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <span className="text-ink-secondary">Service Name</span>
                  <span className="font-semibold text-ink">
                    {healthQuery.data?.service || 'AXLY Chaperone'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <span className="text-ink-secondary">Application Version</span>
                  <span className="font-mono font-medium text-ink">
                    {healthQuery.data?.version ? `v${healthQuery.data.version}` : 'Unavailable'}
                  </span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* MCP & Connection Info */}
        <Card className="min-w-0">
          <CardHeader>
            <div className="min-w-0">
              <CardTitle>Gateway &amp; MCP Runtime Contract</CardTitle>
              <CardDescription>Client connection settings and exposed subsystems</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="divide-y divide-[var(--border-subtle)]">
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-ink-secondary">Backend Target Base URL</span>
                <code className="break-all font-mono text-ink">
                  {API_BASE_URL || 'Same-Origin Dev Proxy (/api)'}
                </code>
              </div>
              <div className="flex items-center justify-between gap-2 py-2.5">
                <span className="text-ink-secondary">HTTP Request Timeout</span>
                <span className="font-mono tabular-nums text-ink">{API_TIMEOUT_MS} ms</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="flex items-center gap-2 text-ink-secondary">
                  <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Admin Session Mode
                </span>
                <span className="break-all font-mono text-ink">
                  {user?.authScheme || 'session_cookie'} ({user?.reviewerId || 'admin'} ·{' '}
                  {user?.role || 'super_admin'})
                </span>
              </div>
              {user?.expiresAt && (
                <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="text-ink-secondary">Session Expires</span>
                  <span className="font-mono tabular-nums text-ink">
                    {formatDateTime(user.expiresAt)}
                  </span>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="flex items-center gap-2 text-ink-secondary">
                  <Terminal className="h-4 w-4 shrink-0" aria-hidden="true" />
                  MCP Server Status
                </span>
                <StatusBadge value="not_applicable" labelOverride="STDIO / NOT EXPOSED OVER HTTP" />
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-panel border border-hairline bg-inset p-3 text-xs text-ink-secondary">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
              <span>
                The Chaperone MCP server runs over <code>stdio</code> transport (
                <code>python -m app.adapters.mcp.server</code>) and is not exposed as an HTTP health
                endpoint in Phase 1/2. All MCP calls route through <code>GatewayService</code> and
                appear in Audit Logs.
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Console Theme Preference */}
      <Card className="min-w-0">
        <CardHeader>
          <div className="min-w-0">
            <CardTitle>Interface Appearance</CardTitle>
            <CardDescription>
              Archival Vellum light ledger by default, with optional Graphite Vault dark mode
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button
            variant={theme === 'light' ? 'primary' : 'outline'}
            size="sm"
            aria-pressed={theme === 'light'}
            onClick={() => setTheme('light')}
          >
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            Light Mode (Default)
          </Button>
          <Button
            variant={theme === 'dark' ? 'primary' : 'outline'}
            size="sm"
            aria-pressed={theme === 'dark'}
            onClick={() => setTheme('dark')}
          >
            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            Dark Mode
          </Button>
        </CardContent>
      </Card>

      {/* Documented Backend Gaps */}
      <Card className="min-w-0">
        <CardHeader>
          <div className="min-w-0">
            <CardTitle>Backend API Coverage &amp; Phase 4 Notes</CardTitle>
            <CardDescription>
              Features intentionally deferred until backend endpoints are added
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-2 text-xs text-ink-secondary">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong className="text-ink">Admin Cookie Sessions &amp; CSRF:</strong> Control-plane
              authentication uses server-managed short-lived <code>HttpOnly</code> session cookies
              verified via <code>/api/v1/auth/login</code> and protected on state changes by{' '}
              <code>X-CSRF-Token</code>. Reviewer identities are derived solely server-side.
            </li>
            <li>
              <strong className="text-ink">Aggregated Metrics Endpoint:</strong> Overview KPIs and
              charts compute directly from real <code>PaginatedResponse.total</code> counts and the
              fetched audit/approval windows.
            </li>
            <li>
              <strong className="text-ink">Policy &amp; Agent Deletion / Key Rotation:</strong> Not
              implemented in Phase 1/2 backend; disable toggles are provided instead to preserve
              append-only audit integrity.
            </li>
            <li>
              <strong className="text-ink">Dynamic Tool Capabilities Endpoint:</strong> Execution
              readiness distinguishes known Phase 2 adapters (<code>file_tool</code>,{' '}
              <code>email_tool</code>, <code>database_tool</code>) from metadata-only tools.
            </li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
