import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Filter, Search, ShieldAlert, X } from 'lucide-react';
import { useAuditEventsQuery } from '../hooks/useAuditEvents';
import { useAgentsQuery } from '../hooks/useAgents';
import { useToolsQuery } from '../hooks/useTools';
import { formatDateTime, formatShortTime, shortenId } from '../utils/formatters';
import { redactSensitivePayload } from '../utils/redaction';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Pagination } from '../components/ui/Pagination';
import { Drawer } from '../components/ui/Drawer';
import { CopyButton } from '../components/ui/CopyButton';
import { DataTable } from '../components/tables/DataTable';

const PRESET_TABS = [
  { id: 'signals', label: 'All Security Signals' },
  { id: 'denied', label: 'Denied & Blocked', decision: 'deny' },
  { id: 'auth', label: 'Unauthorized / Auth', event_type: 'authentication' },
  { id: 'approvals', label: 'Approval Required', decision: 'require_approval' },
  { id: 'exec_fail', label: 'Execution Failures', event_type: 'execution_failed' },
  { id: 'verify_fail', label: 'Verification Failures', verification_status: 'failed' },
];

function isWithinTimeRange(isoString, rangeKey) {
  if (!rangeKey || rangeKey === 'all') return true;
  const ts = new Date(isoString).getTime();
  if (Number.isNaN(ts)) return false;
  const hoursMap = { '1h': 1, '24h': 24, '7d': 24 * 7 };
  const hours = hoursMap[rangeKey];
  if (!hours) return true;
  return Date.now() - ts <= hours * 60 * 60 * 1000;
}

export function SecurityEvents() {
  const [searchParams] = useSearchParams();
  const initialDecision = searchParams.get('decision') || '';
  const initialVerification = searchParams.get('verification_status') || '';

  const [preset, setPreset] = useState(
    initialDecision === 'deny'
      ? 'denied'
      : initialVerification === 'failed'
        ? 'verify_fail'
        : 'signals'
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [correlationLookup, setCorrelationLookup] = useState('');
  const [agentFilter, setAgentFilter] = useState('');
  const [toolFilter, setToolFilter] = useState('');
  const [decisionFilter, setDecisionFilter] = useState(initialDecision);
  const [timeRange, setTimeRange] = useState('all');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const [selectedEvent, setSelectedEvent] = useState(null);

  const activePreset = PRESET_TABS.find((t) => t.id === preset) || PRESET_TABS[0];

  const eventsQuery = useAuditEventsQuery({
    page,
    page_size: pageSize,
    agent_id: agentFilter || undefined,
    tool_name: toolFilter || undefined,
    decision: decisionFilter || activePreset.decision || undefined,
    event_type: activePreset.event_type || undefined,
    verification_status: activePreset.verification_status || undefined,
    correlation_id: correlationLookup.trim() || undefined,
    order: 'desc',
  });

  const agentsQuery = useAgentsQuery({ page: 1, page_size: 100, include_archived: true });
  const toolsQuery = useToolsQuery({ page: 1, page_size: 100 });
  const agentMap = useMemo(
    () => new Map((agentsQuery.data?.items || []).map((a) => [a.id, a])),
    [agentsQuery.data]
  );

  const filteredItems = useMemo(() => {
    let rows = eventsQuery.data?.items || [];
    if (preset === 'signals' && !decisionFilter) {
      rows = rows.filter(
        (ev) =>
          ev.decision === 'deny' ||
          ev.decision === 'require_approval' ||
          ev.event_type === 'authentication' ||
          ev.event_type === 'execution_failed' ||
          ev.event_type === 'approval_rejected' ||
          ev.event_type === 'approval_expired' ||
          ev.verification_status === 'failed' ||
          ev.verification_status === 'validation_failed'
      );
    }
    if (timeRange !== 'all') {
      rows = rows.filter((ev) => isWithinTimeRange(ev.created_at, timeRange));
    }
    const q = searchTerm.trim().toLowerCase();
    if (q) {
      rows = rows.filter(
        (ev) =>
          ev.tool_name.toLowerCase().includes(q) ||
          ev.action.toLowerCase().includes(q) ||
          ev.resource.toLowerCase().includes(q) ||
          ev.reason.toLowerCase().includes(q) ||
          ev.correlation_id.toLowerCase().includes(q)
      );
    }
    return rows;
  }, [eventsQuery.data, preset, decisionFilter, timeRange, searchTerm]);

  const handlePresetChange = (id) => {
    setPreset(id);
    setDecisionFilter('');
    setPage(1);
  };

  const hasFilters = Boolean(
    searchTerm || correlationLookup || agentFilter || toolFilter || decisionFilter || timeRange !== 'all'
  );

  const clearFilters = () => {
    setSearchTerm('');
    setCorrelationLookup('');
    setAgentFilter('');
    setToolFilter('');
    setDecisionFilter('');
    setTimeRange('all');
    setPage(1);
  };

  const columns = [
    {
      key: 'created_at',
      header: 'Seq / Time',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (ev) => (
        <div className="space-y-0.5 whitespace-nowrap tabular-nums">
          <div className="text-xs font-medium text-ink" title={formatDateTime(ev.created_at)}>
            {ev.chain_seq != null ? (
              <span className="font-mono text-ink-secondary">#{ev.chain_seq} · </span>
            ) : null}
            {formatShortTime(ev.created_at)}
          </div>
          <div className="font-mono text-xs text-accent-text">
            {shortenId(ev.correlation_id)}
          </div>
        </div>
      ),
    },
    {
      key: 'decision',
      header: 'Signal / Type',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (ev) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge value={ev.decision} />
          <span className="rounded-control border border-hairline bg-inset px-1.5 py-0.5 font-mono text-xs text-ink-secondary">
            {ev.event_type}
          </span>
        </div>
      ),
    },
    {
      key: 'target',
      header: 'Agent · Tool · Resource',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (ev) => {
        const ag = ev.agent_id ? agentMap.get(ev.agent_id) : null;
        return (
          <div className="max-w-[210px] space-y-0.5">
            {!ev.agent_id ? (
              <span className="block font-mono text-xs font-medium [color:var(--status-danger-fg)]">
                Unauthenticated
              </span>
            ) : (
              <span className="block truncate text-xs font-semibold text-ink">
                {ag?.name || shortenId(ev.agent_id)}
              </span>
            )}
            <div className="truncate font-mono text-xs font-medium text-ink">
              {ev.tool_name}.{ev.action}
            </div>
            <p className="truncate font-mono text-xs text-ink-secondary" title={ev.resource}>
              {ev.resource}
            </p>
          </div>
        );
      },
    },
    {
      key: 'verification',
      header: 'Verification / Exec',
      headerClassName: 'px-3',
      cellClassName: 'px-3',
      render: (ev) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge value={ev.verification_status} />
          <StatusBadge value={ev.execution_status} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <p className="text-sm text-ink-secondary">
        Security signal stream across authentication rejections, policy denials, suspicious validation blocks, human approvals, and verification failures.
      </p>

      {/* Preset Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-hairline pb-3">
        {PRESET_TABS.map((tab) => {
          const active = preset === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => handlePresetChange(tab.id)}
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
        <div className="space-y-3 border-b border-hairline bg-rail/40 p-4">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search resource or reason..."
                aria-label="Search security events"
                className="h-8 w-full rounded-control border border-strong bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
              />
            </div>

            <input
              type="text"
              value={correlationLookup}
              onChange={(e) => {
                setCorrelationLookup(e.target.value);
                setPage(1);
              }}
              placeholder="Exact Correlation ID..."
              aria-label="Correlation ID lookup"
              className="h-8 w-full rounded-control border border-strong bg-surface px-2.5 font-mono text-xs text-ink placeholder:text-ink-muted focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            />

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
              {(agentsQuery.data?.items || []).map((a) => (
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
              {(toolsQuery.data?.items || []).map((t) => (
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
              <option value="">Decision: Any</option>
              <option value="deny">DENY</option>
              <option value="require_approval">REQUIRE_APPROVAL</option>
              <option value="allow">ALLOW</option>
            </select>

            <select
              aria-label="Filter by time range"
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
              className="h-8 w-full rounded-control border border-strong bg-surface px-2.5 text-xs text-ink focus-visible:border-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/40"
            >
              <option value="all">Time: All</option>
              <option value="1h">Last 1h</option>
              <option value="24h">Last 24h</option>
              <option value="7d">Last 7d</option>
            </select>

            <div className="flex items-center justify-between gap-2 sm:col-span-2">
              <span className="text-xs font-medium tabular-nums text-ink-secondary">
                {filteredItems.length} signal{filteredItems.length === 1 ? '' : 's'} shown
              </span>
              {hasFilters && (
                <Button variant="ghost" size="xs" onClick={clearFilters}>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear
                </Button>
              )}
            </div>
          </div>

          {timeRange !== 'all' && (
            <p className="flex items-center gap-1.5 text-xs text-ink-secondary">
              <Filter className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Time-range filter applies client-side to the fetched page (backend audit API does not yet expose start/end date query parameters).
              </span>
            </p>
          )}
        </div>

        <DataTable
          columns={columns}
          rows={filteredItems}
          isLoading={eventsQuery.isLoading}
          error={eventsQuery.error}
          onRetry={() => eventsQuery.refetch()}
          onRowClick={(ev) => setSelectedEvent(ev)}
          emptyIcon={ShieldAlert}
          emptyTitle="No matching security events"
          emptyDescription="No security events matched the active filters."
        />

        <Pagination
          page={page}
          pageSize={pageSize}
          total={eventsQuery.data?.total || 0}
          totalPages={eventsQuery.data?.total_pages || 0}
          onPageChange={setPage}
        />
      </Card>

      <Drawer
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title="Security Event Detail"
        subtitle={selectedEvent ? `Event ${selectedEvent.id}` : ''}
      >
        {selectedEvent && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={selectedEvent.decision} />
              <StatusBadge value={selectedEvent.execution_status} />
              <StatusBadge value={selectedEvent.verification_status} />
            </div>

            <div className="rounded-panel border border-hairline bg-inset p-4">
              <p className="font-semibold text-ink">Reason</p>
              <p className="mt-1 text-ink">{selectedEvent.reason}</p>
            </div>

            <div className="grid gap-3 rounded-panel border border-hairline bg-surface p-4 sm:grid-cols-2">
              <div className="min-w-0">
                <span className="text-ink-secondary">Correlation ID</span>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-ink">
                  <span className="break-all">{selectedEvent.correlation_id}</span>
                  <CopyButton value={selectedEvent.correlation_id} label="CID" iconOnly />
                </div>
              </div>
              <div>
                <span className="text-ink-secondary">Timestamp &amp; Chain</span>
                <p className="mt-0.5 tabular-nums text-ink">
                  {formatDateTime(selectedEvent.created_at)}
                  {selectedEvent.chain_seq != null ? ` · #${selectedEvent.chain_seq}` : ''}
                </p>
              </div>
              <div>
                <span className="text-ink-secondary">Tool &amp; Action</span>
                <p className="mt-0.5 font-mono font-medium text-ink">
                  {selectedEvent.tool_name}.{selectedEvent.action}
                </p>
              </div>
              <div className="min-w-0">
                <span className="text-ink-secondary">Resource</span>
                <p className="mt-0.5 break-all font-mono text-ink">{selectedEvent.resource}</p>
              </div>
              {selectedEvent.policy_id && (
                <div>
                  <span className="text-ink-secondary">Policy Rule</span>
                  <p className="mt-0.5 font-mono text-ink">
                    {shortenId(selectedEvent.policy_id)} (v{selectedEvent.policy_version ?? '—'})
                  </p>
                </div>
              )}
              {selectedEvent.reviewer_id && (
                <div>
                  <span className="text-ink-secondary">Reviewer</span>
                  <p className="mt-0.5 font-mono text-ink">{selectedEvent.reviewer_id}</p>
                </div>
              )}
            </div>

            {selectedEvent.policy_metadata && (
              <div>
                <h4 className="font-semibold text-ink">Policy Metadata</h4>
                <pre className="mt-1 overflow-auto rounded-control border border-hairline bg-inset p-3 font-mono text-xs text-ink">
                  {JSON.stringify(redactSensitivePayload(selectedEvent.policy_metadata), null, 2)}
                </pre>
              </div>
            )}

            {selectedEvent.execution_metadata && (
              <div>
                <h4 className="font-semibold text-ink">Execution Metadata</h4>
                <pre className="mt-1 overflow-auto rounded-control border border-hairline bg-inset p-3 font-mono text-xs text-ink">
                  {JSON.stringify(redactSensitivePayload(selectedEvent.execution_metadata), null, 2)}
                </pre>
              </div>
            )}

            {selectedEvent.record_hash && (
              <div>
                <h4 className="font-semibold text-ink">Record Hash Digest</h4>
                <div className="mt-1 flex items-center justify-between gap-2 rounded-control border border-hairline bg-inset px-2.5 py-1.5">
                  <code className="min-w-0 break-all font-mono text-xs text-ink">
                    {selectedEvent.record_hash}
                  </code>
                  <CopyButton value={selectedEvent.record_hash} label="Record Hash" iconOnly />
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2">
              <Link
                to={`/audit-logs?correlation_id=${encodeURIComponent(selectedEvent.correlation_id)}`}
                className="flex-1"
              >
                <Button size="sm" className="w-full">
                  Open Full Correlation Timeline in Audit Logs
                </Button>
              </Link>
              {selectedEvent.approval_id && (
                <Link to={`/approvals?highlight=${selectedEvent.approval_id}`}>
                  <Button size="sm" variant="outline">
                    View Approval Ticket
                  </Button>
                </Link>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
