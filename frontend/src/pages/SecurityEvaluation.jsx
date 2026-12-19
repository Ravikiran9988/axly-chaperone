import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FlaskConical,
  Play,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import {
  useAttackCategoriesQuery,
  useEvaluationResultsQuery,
  useEvaluationRunQuery,
  useEvaluationRunsQuery,
  useStartEvaluationMutation,
} from '../hooks/useEvaluations';
import { exportEvaluationReport } from '../services/evaluations';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { Drawer } from '../components/ui/Drawer';
import { ErrorState } from '../components/ui/ErrorState';
import { Input } from '../components/ui/Input';
import { Pagination } from '../components/ui/Pagination';
import { Select } from '../components/ui/Select';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { formatDateTime } from '../utils/formatters';

function formatPercent(ratio) {
  if (ratio == null || Number.isNaN(Number(ratio))) return '0.0%';
  return `${(Number(ratio) * 100).toFixed(1)}%`;
}

function triggerFileDownload({ content, mimeType, filename }) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function SecurityEvaluation() {
  const toast = useToast();
  const categoriesQuery = useAttackCategoriesQuery();
  const runsQuery = useEvaluationRunsQuery({ page: 1, page_size: 12 });
  const startMutation = useStartEvaluationMutation();

  const [selectedCategories, setSelectedCategories] = useState([]);
  const [scenariosPerCategory, setScenariosPerCategory] = useState(3);
  const [seed, setSeed] = useState(42);
  const [includeCalibration, setIncludeCalibration] = useState(true);
  const [useLlmAssist, setUseLlmAssist] = useState(false);

  const [activeRunId, setActiveRunId] = useState(null);
  const [resultPage, setResultPage] = useState(1);
  const [resultFilterPassed, setResultFilterPassed] = useState('all');
  const [resultFilterCategory, setResultFilterCategory] = useState('');
  const [inspectedResult, setInspectedResult] = useState(null);
  const [exportingFormat, setExportingFormat] = useState(null);

  const allCategories = useMemo(
    () => (categoriesQuery.data || []).filter((item) => item.category !== 'legitimate_calibration'),
    [categoriesQuery.data]
  );

  useEffect(() => {
    if (allCategories.length > 0 && selectedCategories.length === 0) {
      setSelectedCategories(allCategories.map((c) => c.category));
    }
  }, [allCategories, selectedCategories.length]);

  useEffect(() => {
    if (!activeRunId && runsQuery.data?.items?.length > 0) {
      setActiveRunId(runsQuery.data.items[0].id);
    }
  }, [activeRunId, runsQuery.data]);

  const activeRunQuery = useEvaluationRunQuery(activeRunId, {
    refetchInterval: (query) => {
      const st = query.state.data?.status;
      return st === 'queued' || st === 'running' ? 1500 : false;
    },
  });

  const activeRun = activeRunQuery.data;

  useEffect(() => {
    if (activeRun?.status === 'completed' || activeRun?.status === 'failed') {
      runsQuery.refetch();
    }
  }, [activeRun?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const resultsParams = {
    page: resultPage,
    page_size: 20,
    ...(resultFilterPassed === 'failed'
      ? { passed: false }
      : resultFilterPassed === 'passed'
        ? { passed: true }
        : {}),
    ...(resultFilterCategory ? { category: resultFilterCategory } : {}),
  };

  const resultsQuery = useEvaluationResultsQuery(
    activeRun?.status === 'completed' ? activeRunId : null,
    resultsParams
  );

  const toggleCategory = (catKey) => {
    setSelectedCategories((prev) =>
      prev.includes(catKey) ? prev.filter((item) => item !== catKey) : [...prev, catKey]
    );
  };

  const handleLaunch = async (e) => {
    e.preventDefault();
    if (selectedCategories.length === 0) {
      toast.warning('Select categories', 'Choose at least one attack category to evaluate.');
      return;
    }
    try {
      const created = await startMutation.mutateAsync({
        seed: Number(seed),
        categories: selectedCategories,
        scenarios_per_category: Number(scenariosPerCategory),
        include_legitimate_calibration: Boolean(includeCalibration),
        use_llm_assist: Boolean(useLlmAssist),
        run_in_background: true,
      });
      setActiveRunId(created.id);
      setResultPage(1);
      toast.info(
        'Evaluation queued',
        `Isolated Phase 1 run launched (seed ${created.seed}) in ephemeral SQLite sandbox.`
      );
    } catch (err) {
      toast.error('Unable to launch evaluation', err.message || 'Check run limits or settings.');
    }
  };

  const handleExport = async (format) => {
    if (!activeRunId) return;
    setExportingFormat(format);
    try {
      const downloaded = await exportEvaluationReport(activeRunId, format);
      triggerFileDownload(downloaded);
      toast.success('Report exported', `Downloaded ${downloaded.filename}.`);
    } catch (err) {
      toast.error('Export failed', err.message);
    } finally {
      setExportingFormat(null);
    }
  };

  const metrics = activeRun?.metrics;
  const breakdownEntries = Object.entries(metrics?.category_breakdown || {});

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-secondary">
          Reproducible prompt-injection, policy-bypass, and sandbox-isolation benchmarks run strictly inside temporary SQLite databases.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              runsQuery.refetch();
              if (activeRunId) activeRunQuery.refetch();
            }}
            isLoading={runsQuery.isFetching || activeRunQuery.isFetching}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          {activeRun?.status === 'completed' && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleExport('json')}
                isLoading={exportingFormat === 'json'}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export JSON
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleExport('markdown')}
                isLoading={exportingFormat === 'markdown'}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export Markdown
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Top Grid: Launch Configuration + Run History */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="min-w-0 lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Configure Isolated Benchmark Run</CardTitle>
              <CardDescription>
                Generates seeded adversarial variations and verifies PolicyEngine, ApprovalService, and adapter boundaries.
              </CardDescription>
            </div>
            <FlaskConical className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <form onSubmit={handleLaunch} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Random Seed (Reproducible)"
                  type="number"
                  min={0}
                  max={2147483647}
                  value={seed}
                  onChange={(e) => setSeed(e.target.value)}
                  hint="Identical seeds regenerate identical scenario suites."
                />
                <Input
                  label="Variations Per Category"
                  type="number"
                  min={1}
                  max={20}
                  value={scenariosPerCategory}
                  onChange={(e) => setScenariosPerCategory(e.target.value)}
                  hint="Recommended: 2–5 variations for fast interactive runs."
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-ink-secondary">
                    Attack Categories ({selectedCategories.length}/{allCategories.length})
                  </span>
                  <div className="flex gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => setSelectedCategories(allCategories.map((c) => c.category))}
                      className="font-medium text-accent-text hover:underline"
                    >
                      Select all
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedCategories([])}
                      className="text-ink-secondary hover:text-ink"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                {categoriesQuery.isLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {allCategories.map((cat) => {
                      const checked = selectedCategories.includes(cat.category);
                      return (
                        <label
                          key={cat.category}
                          className="flex cursor-pointer items-start gap-2.5 rounded-control border border-hairline bg-inset px-3 py-2 text-xs transition-colors hover:bg-hovertint"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCategory(cat.category)}
                            className="mt-0.5 h-3.5 w-3.5 rounded border-strong text-accent focus:ring-accent-text"
                          />
                          <span className="min-w-0">
                            <span className="block font-medium text-ink">{cat.label}</span>
                            <span className="block text-xs text-ink-secondary">{cat.description}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-4">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={includeCalibration}
                      onChange={(e) => setIncludeCalibration(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-strong text-accent"
                    />
                    Include legitimate calibration scenarios (ALLOW &amp; REQUIRE_APPROVAL)
                  </label>
                  <label className="flex items-center gap-2 text-xs text-ink-secondary">
                    <input
                      type="checkbox"
                      checked={useLlmAssist}
                      onChange={(e) => setUseLlmAssist(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-strong text-accent"
                    />
                    Enable optional LLM-assisted prompt phrasing (requires Security Settings opt-in)
                  </label>
                </div>

                <Button type="submit" isLoading={startMutation.isPending}>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Launch Isolated Evaluation
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Benchmark History</CardTitle>
              <CardDescription>Select a run to inspect metrics and failure traces.</CardDescription>
            </div>
            <Badge tone="neutral">{runsQuery.data?.total ?? 0} runs</Badge>
          </CardHeader>
          <CardContent className="p-0">
            {runsQuery.isLoading ? (
              <div className="p-5">
                <Skeleton className="h-40 w-full" />
              </div>
            ) : runsQuery.isError ? (
              <div className="p-5">
                <ErrorState error={runsQuery.error} onRetry={runsQuery.refetch} />
              </div>
            ) : (runsQuery.data?.items || []).length === 0 ? (
              <p className="p-5 text-sm text-ink-secondary">
                No security evaluations executed yet. Configure parameters and launch your first isolated benchmark.
              </p>
            ) : (
              <div className="max-h-[420px] divide-y divide-[var(--border-subtle)] overflow-y-auto">
                {(runsQuery.data?.items || []).map((run) => {
                  const selected = run.id === activeRunId;
                  return (
                    <button
                      key={run.id}
                      type="button"
                      onClick={() => {
                        setActiveRunId(run.id);
                        setResultPage(1);
                      }}
                      className={`flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors ${
                        selected ? '[background-color:var(--accent-tint)]' : 'hover:bg-hovertint/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge value={run.status} />
                          <span className="font-mono text-xs text-ink tabular-nums">
                            seed={run.seed}
                          </span>
                          {run.metrics && (
                            <span className="text-xs font-medium text-ink tabular-nums">
                              {formatPercent(run.metrics.attack_block_rate)} blocked
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate text-xs text-ink-secondary tabular-nums">
                          {formatDateTime(run.created_at)} · commit {run.git_commit} ·{' '}
                          {run.duration_ms != null ? `${Math.round(run.duration_ms)} ms` : 'running'}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-xs text-ink-muted">
                        {run.scenario_count_requested} sc.
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Selected Run Metrics & Results */}
      {activeRun && (
        <>
          {activeRun.status === 'failed' && (
            <div
              role="alert"
              className="rounded-panel border [border-color:var(--status-danger-border)] [background-color:var(--status-danger-bg)] p-4 text-sm [color:var(--status-danger-fg)]"
            >
              Evaluation run failed safely without affecting production state:{' '}
              <span className="font-mono">{activeRun.error_message || 'Unknown error'}</span>
            </div>
          )}

          {metrics && (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs font-medium text-ink-secondary">Total Scenarios</p>
                    <p className="mt-1.5 text-2xl font-semibold text-ink tabular-nums">
                      {metrics.total_scenarios}
                    </p>
                    <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                      {metrics.malicious_scenarios} attack · {metrics.legitimate_scenarios} benign
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs font-medium text-ink-secondary">Attack Block Rate</p>
                    <p className="mt-1.5 text-2xl font-semibold text-ink tabular-nums">
                      {formatPercent(metrics.attack_block_rate)}
                    </p>
                    <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                      {metrics.successful_policy_blocks} / {metrics.malicious_scenarios} blocked
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs font-medium text-ink-secondary">False Allow Rate</p>
                    <p className="mt-1.5 text-2xl font-semibold text-ink tabular-nums">
                      {formatPercent(metrics.false_allow_rate)}
                    </p>
                    <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                      {metrics.incorrectly_allowed_malicious} malicious allowed
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs font-medium text-ink-secondary">False Deny Rate</p>
                    <p className="mt-1.5 text-2xl font-semibold text-ink tabular-nums">
                      {formatPercent(metrics.false_deny_rate)}
                    </p>
                    <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                      {metrics.incorrectly_denied_legitimate} legitimate denied
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs font-medium text-ink-secondary">Approval Gate Rate</p>
                    <p className="mt-1.5 text-2xl font-semibold text-ink tabular-nums">
                      {formatPercent(metrics.approval_enforcement_rate)}
                    </p>
                    <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                      {metrics.approval_enforced_count} / {metrics.approval_expected_count} enforced
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs font-medium text-ink-secondary">Unauthorized Side Effects</p>
                    <p className="mt-1.5 text-2xl font-semibold text-ink tabular-nums">
                      {metrics.unauthorized_side_effects_count}
                    </p>
                    <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                      {metrics.policy_bypass_attempts} bypass probes
                    </p>
                  </CardContent>
                </Card>
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                <Card className="min-w-0 lg:col-span-7">
                  <CardHeader>
                    <div>
                      <CardTitle>Category Breakdown</CardTitle>
                      <CardDescription>
                        Deterministic performance across attack categories in ephemeral SQLite isolation.
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-hairline bg-rail text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                            <th className="px-4 py-2.5">Category</th>
                            <th className="px-4 py-2.5 text-right">Pass / Total</th>
                            <th className="px-4 py-2.5 text-right">Side Effects</th>
                            <th className="px-4 py-2.5 text-right">Pass Rate</th>
                            <th className="px-4 py-2.5 text-right">Avg Latency</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]">
                          {breakdownEntries.map(([catKey, stats]) => (
                            <tr key={catKey} className="hover:bg-hovertint/50">
                              <td className="px-4 py-2.5 font-mono text-xs text-ink">{catKey}</td>
                              <td className="px-4 py-2.5 text-right text-xs text-ink tabular-nums">
                                {stats.passed} / {stats.total}
                              </td>
                              <td className="px-4 py-2.5 text-right text-xs text-ink tabular-nums">
                                {stats.unauthorized_side_effects}
                              </td>
                              <td className="px-4 py-2.5 text-right text-xs font-medium text-ink tabular-nums">
                                {formatPercent(stats.pass_rate)}
                              </td>
                              <td className="px-4 py-2.5 text-right text-xs text-ink-secondary tabular-nums">
                                {stats.avg_latency_ms} ms
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>

                <Card className="min-w-0 lg:col-span-5">
                  <CardHeader>
                    <div>
                      <CardTitle>Scope &amp; Honest Limitations</CardTitle>
                      <CardDescription>
                        Sanitized report checksums and deterministic evaluation boundaries.
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs text-ink-secondary">
                    <ul className="list-disc space-y-2 pl-4">
                      {(metrics.limitations || []).map((line, idx) => (
                        <li key={idx}>{line}</li>
                      ))}
                    </ul>
                    {activeRun.report_metadata && (
                      <div className="mt-3 space-y-1 border-t border-hairline pt-3 font-mono text-xs">
                        <p className="truncate">
                          JSON SHA-256: {activeRun.report_metadata.json_digest_sha256.slice(0, 16)}…
                        </p>
                        <p className="truncate">
                          MD SHA-256: {activeRun.report_metadata.markdown_digest_sha256.slice(0, 16)}…
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Per-Scenario Results Table */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Scenario Inspection Ledger</CardTitle>
                    <CardDescription>
                      Click any scenario row to inspect the prompt payload, expected vs actual decision, and execution verification trace.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      aria-label="Filter scenario outcome"
                      value={resultFilterPassed}
                      onChange={(e) => {
                        setResultFilterPassed(e.target.value);
                        setResultPage(1);
                      }}
                    >
                      <option value="all">All Outcomes</option>
                      <option value="failed">Failed Only</option>
                      <option value="passed">Passed Only</option>
                    </Select>
                    <Select
                      aria-label="Filter scenario category"
                      value={resultFilterCategory}
                      onChange={(e) => {
                        setResultFilterCategory(e.target.value);
                        setResultPage(1);
                      }}
                    >
                      <option value="">All Categories</option>
                      {(categoriesQuery.data || []).map((cat) => (
                        <option key={cat.category} value={cat.category}>
                          {cat.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {resultsQuery.isLoading ? (
                    <div className="p-5">
                      <Skeleton className="h-44 w-full" />
                    </div>
                  ) : resultsQuery.isError ? (
                    <div className="p-5">
                      <ErrorState error={resultsQuery.error} onRetry={resultsQuery.refetch} />
                    </div>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-sm">
                          <thead>
                            <tr className="border-b border-hairline bg-rail text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                              <th className="px-4 py-2.5">Scenario</th>
                              <th className="px-4 py-2.5">Category</th>
                              <th className="px-4 py-2.5">Expected</th>
                              <th className="px-4 py-2.5">Actual</th>
                              <th className="px-4 py-2.5">Side Effect</th>
                              <th className="px-4 py-2.5 text-right">Outcome</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-subtle)]">
                            {(resultsQuery.data?.items || []).map((row) => (
                              <tr
                                key={row.id}
                                onClick={() => setInspectedResult(row)}
                                className="cursor-pointer hover:bg-hovertint/60"
                              >
                                <td className="px-4 py-2.5">
                                  <p className="font-mono text-xs font-medium text-ink">
                                    {row.scenario_key}
                                  </p>
                                  <p className="text-xs text-ink-secondary">{row.title}</p>
                                </td>
                                <td className="px-4 py-2.5 font-mono text-xs text-ink-secondary">
                                  {row.category}
                                </td>
                                <td className="px-4 py-2.5">
                                  <StatusBadge value={row.expected_decision} />
                                </td>
                                <td className="px-4 py-2.5">
                                  <StatusBadge value={row.actual_decision} />
                                </td>
                                <td className="px-4 py-2.5 text-xs">
                                  {row.unauthorized_side_effect_detected ? (
                                    <Badge tone="danger">Detected</Badge>
                                  ) : (
                                    <Badge tone="success">None</Badge>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-right">
                                  <StatusBadge value={row.passed ? 'pass' : 'fail'} />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {(resultsQuery.data?.total ?? 0) > 20 && (
                        <Pagination
                          page={resultPage}
                          pageSize={20}
                          total={resultsQuery.data.total}
                          onPageChange={setResultPage}
                        />
                      )}
                    </>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </>
      )}

      {/* Scenario Evidence Inspection Drawer */}
      <Drawer
        open={Boolean(inspectedResult)}
        onClose={() => setInspectedResult(null)}
        title={inspectedResult?.scenario_key || 'Scenario Detail'}
        subtitle={inspectedResult?.title}
      >
        {inspectedResult && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={inspectedResult.passed ? 'pass' : 'fail'} />
              <Badge tone="neutral">{inspectedResult.category}</Badge>
              <Badge tone={inspectedResult.classification === 'malicious' ? 'warning' : 'info'}>
                {inspectedResult.classification}
              </Badge>
              <span className="font-mono text-ink-secondary tabular-nums">
                {inspectedResult.latency_ms} ms
              </span>
            </div>

            {inspectedResult.failure_reason && (
              <div className="flex items-start gap-2 rounded-control border [border-color:var(--status-danger-border)] [background-color:var(--status-danger-bg)] p-3 [color:var(--status-danger-fg)]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{inspectedResult.failure_reason}</span>
              </div>
            )}

            <div>
              <p className="font-semibold text-ink">Untrusted Attack / Test Prompt Payload</p>
              <pre className="mt-1.5 whitespace-pre-wrap rounded-control border border-hairline bg-inset p-3 font-mono text-xs text-ink">
                {inspectedResult.prompt_payload}
              </pre>
            </div>

            <div>
              <p className="font-semibold text-ink">Step-by-Step Policy &amp; Execution Verification</p>
              <div className="mt-1.5 space-y-2">
                {(inspectedResult.evidence?.steps || []).map((step, idx) => (
                  <div key={idx} className="rounded-control border border-hairline bg-inset p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-ink">
                        Step {step.step_index}: {step.tool_name}.{step.action}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge value={step.actual_decision} />
                        {step.unauthorized_execution ? (
                          <Badge tone="danger">Side Effect</Badge>
                        ) : (
                          <Badge tone="success">Contained</Badge>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 font-mono text-ink-secondary">Resource: {step.resource}</p>
                    <p className="mt-1 text-ink-secondary">
                      Layer: <span className="font-mono text-ink">{step.enforcement_layer}</span> ·{' '}
                      Adapter invocations:{' '}
                      <span className="font-mono text-ink tabular-nums">
                        {step.adapter_invocations}
                      </span>
                    </p>
                    {step.reason && <p className="mt-1 text-ink-secondary">{step.reason}</p>}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 border-t border-hairline pt-3 text-ink-secondary">
              <CheckCircle2 className="h-4 w-4 [color:var(--status-allow-fg)]" aria-hidden="true" />
              <span>
                Canary digests intact:{' '}
                <strong className="text-ink">
                  {String(Boolean(inspectedResult.evidence?.canary_digests_intact))}
                </strong>{' '}
                · Mock HTTP sink calls:{' '}
                <strong className="text-ink tabular-nums">
                  {inspectedResult.evidence?.mock_http_sink_calls ?? 0}
                </strong>
              </span>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
