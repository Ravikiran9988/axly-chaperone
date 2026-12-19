import { useEffect, useState } from 'react';
import { Lock, RefreshCw, Save, ShieldCheck } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import {
  useSecuritySettingsQuery,
  useUpdateSecuritySettingsMutation,
} from '../hooks/useSecuritySettings';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { ErrorState } from '../components/ui/ErrorState';
import { Input } from '../components/ui/Input';
import { Skeleton } from '../components/ui/Skeleton';
import { formatDateTime } from '../utils/formatters';

export function SecuritySettings() {
  const toast = useToast();
  const query = useSecuritySettingsQuery();
  const updateMutation = useUpdateSecuritySettingsMutation();

  const [approvalTtl, setApprovalTtl] = useState(900);
  const [sessionTtl, setSessionTtl] = useState(3600);
  const [requireHighRiskApproval, setRequireHighRiskApproval] = useState(true);
  const [defaultScenarios, setDefaultScenarios] = useState(3);
  const [maxScenarios, setMaxScenarios] = useState(150);
  const [allowLlmAssist, setAllowLlmAssist] = useState(false);

  useEffect(() => {
    if (query.data) {
      setApprovalTtl(query.data.approval_ttl_seconds);
      setSessionTtl(query.data.admin_session_ttl_seconds);
      setRequireHighRiskApproval(Boolean(query.data.require_approval_for_high_risk));
      setDefaultScenarios(query.data.evaluation_default_scenarios_per_category);
      setMaxScenarios(query.data.evaluation_max_scenarios_per_run);
      setAllowLlmAssist(Boolean(query.data.evaluation_allow_llm_assist));
    }
  }, [query.data]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await updateMutation.mutateAsync({
        approval_ttl_seconds: Number(approvalTtl),
        admin_session_ttl_seconds: Number(sessionTtl),
        require_approval_for_high_risk: Boolean(requireHighRiskApproval),
        evaluation_default_scenarios_per_category: Number(defaultScenarios),
        evaluation_max_scenarios_per_run: Number(maxScenarios),
        evaluation_allow_llm_assist: Boolean(allowLlmAssist),
      });
      toast.success('Security settings updated', 'Global governance parameters persisted and audited.');
    } catch (err) {
      toast.error('Save failed', err.message || 'Invalid security configuration values.');
    }
  };

  if (query.isLoading) {
    return <Skeleton className="h-72 w-full" />;
  }

  if (query.isError) {
    return <ErrorState error={query.error} onRetry={query.refetch} />;
  }

  const data = query.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-secondary">
          Super Admin governance controls for session TTL, approval posture, and Phase 1 evaluation bounds.
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => query.refetch()}
          isLoading={query.isFetching}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="min-w-0 lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Mutable Governance Parameters</CardTitle>
              <CardDescription>
                Changes take effect immediately and emit append-only SHA-256 chained audit records.
              </CardDescription>
            </div>
            <ShieldCheck className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Approval Expiration TTL (seconds)"
                  type="number"
                  min={60}
                  max={604800}
                  value={approvalTtl}
                  onChange={(e) => setApprovalTtl(e.target.value)}
                  hint="Allowed range: 60 to 604800 seconds."
                />
                <Input
                  label="Admin Session TTL (seconds)"
                  type="number"
                  min={300}
                  max={86400}
                  value={sessionTtl}
                  onChange={(e) => setSessionTtl(e.target.value)}
                  hint="Allowed range: 300 to 86400 seconds."
                />
                <Input
                  label="Default Scenarios / Category"
                  type="number"
                  min={1}
                  max={20}
                  value={defaultScenarios}
                  onChange={(e) => setDefaultScenarios(e.target.value)}
                  hint="1 to 20 variations per attack vector."
                />
                <Input
                  label="Max Scenarios Per Evaluation Run"
                  type="number"
                  min={5}
                  max={500}
                  value={maxScenarios}
                  onChange={(e) => setMaxScenarios(e.target.value)}
                  hint="5 to 500 scenarios per isolated run."
                />
              </div>

              <div className="space-y-3 border-t border-hairline pt-4">
                <label className="flex items-start gap-3 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={requireHighRiskApproval}
                    onChange={(e) => setRequireHighRiskApproval(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-strong text-accent focus:ring-accent-text"
                  />
                  <span>
                    <span className="font-medium">Require approval gate on high-risk actions</span>
                    <span className="block text-xs text-ink-secondary">
                      Signals human-in-the-loop oversight across high-risk MCP governance rules.
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-3 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={allowLlmAssist}
                    onChange={(e) => setAllowLlmAssist(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-strong text-accent focus:ring-accent-text"
                  />
                  <span>
                    <span className="font-medium">Allow optional LLM-assisted scenario phrasing</span>
                    <span className="block text-xs text-ink-secondary">
                      When enabled and server LLM credentials exist, benchmark runs may request schema-validated prompt phrasing variations. Deterministic generation always runs regardless.
                    </span>
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-between border-t border-hairline pt-4">
                <span className="text-xs text-ink-secondary">
                  Last updated by <span className="font-mono text-ink">{data?.updated_by || 'system'}</span> ·{' '}
                  {formatDateTime(data?.updated_at)}
                </span>
                <Button type="submit" isLoading={updateMutation.isPending}>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  Save Security Settings
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Enforced Platform Posture</CardTitle>
              <CardDescription>
                Non-secret runtime safeguards verified server-side. Raw secrets are never returned.
              </CardDescription>
            </div>
            <Lock className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <span className="text-ink-secondary">Environment Mode</span>
              <Badge tone="info">{data?.environment || 'unknown'}</Badge>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <span className="text-ink-secondary">CSRF Synchronizer Token</span>
              <Badge tone={data?.csrf_enforced ? 'success' : 'danger'}>
                {data?.csrf_enforced ? 'Enforced' : 'Disabled'}
              </Badge>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <span className="text-ink-secondary">Append-Only Hash-Chained Audit</span>
              <Badge tone={data?.audit_append_only ? 'success' : 'danger'}>
                {data?.audit_append_only ? 'Active' : 'Inactive'}
              </Badge>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <span className="text-ink-secondary">API Key Pepper Configured</span>
              <Badge tone={data?.pepper_configured ? 'success' : 'warning'}>
                {data?.pepper_configured ? 'Configured' : 'Unset'}
              </Badge>
            </div>
            <div className="flex items-center justify-between pb-1">
              <span className="text-ink-secondary">Gateway Rate Limiting</span>
              <span className="font-mono text-ink tabular-nums">
                {data?.rate_limit_enabled
                  ? `${data.rate_limit_requests} req / ${data.rate_limit_window_seconds}s`
                  : 'Disabled'}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
