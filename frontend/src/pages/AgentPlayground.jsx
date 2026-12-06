import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  ChevronDown,
  ChevronRight,
  Cpu,
  History,
  Play,
  Send,
  Shield,
  Terminal,
} from 'lucide-react';
import { useAgentsQuery } from '../hooks/useAgents';
import { useExecutePlaygroundMutation, usePlaygroundStatusQuery } from '../hooks/usePlayground';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatShortTime, shortenId } from '../utils/formatters';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { ErrorState } from '../components/ui/ErrorState';
import { Textarea } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PlaygroundResultPanel } from '../components/playground/PlaygroundResultPanel';
import {
  PLAYGROUND_DEMO_SCENARIOS,
  PLAYGROUND_EXAMPLE_PROMPTS,
} from '../components/playground/playgroundScenarios';

function pickDefaultActiveAgent(agents) {
  const active = agents.filter((ag) => ag.status === 'active');
  if (active.length === 0) return '';
  const groqPreferred = active.find((ag) => ag.name.toLowerCase().startsWith('groq-demo-agent'));
  return (groqPreferred || active[0]).id;
}

export function AgentPlayground() {
  const { canApprove } = useAuth();
  const toast = useToast();

  const statusQuery = usePlaygroundStatusQuery();
  const agentsQuery = useAgentsQuery({ page: 1, page_size: 100 });
  const executeMutation = useExecutePlaygroundMutation();

  const agents = agentsQuery.data?.items || [];
  const activeAgents = useMemo(
    () => agents.filter((agent) => agent.status === 'active'),
    [agents]
  );
  const disabledCount = agents.length - activeAgents.length;

  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [promptText, setPromptText] = useState('');
  const [scenariosOpen, setScenariosOpen] = useState(true);
  const [history, setHistory] = useState([]);
  const [selectedRunId, setSelectedRunId] = useState(null);
  const [pendingSubmission, setPendingSubmission] = useState(null);
  const [lastSubmission, setLastSubmission] = useState(null);
  const [executionError, setExecutionError] = useState(null);

  useEffect(() => {
    if (agents.length === 0) return;
    const stillActive = activeAgents.some((ag) => ag.id === selectedAgentId);
    if (!selectedAgentId || !stillActive) {
      setSelectedAgentId(pickDefaultActiveAgent(agents));
    }
  }, [agents, activeAgents, selectedAgentId]);

  const selectedAgent = useMemo(
    () => agents.find((ag) => ag.id === selectedAgentId) || null,
    [agents, selectedAgentId]
  );

  const selectedAgentActive = selectedAgent?.status === 'active';
  const llmConfigured = statusQuery.data ? Boolean(statusQuery.data.llm_configured) : true;
  const canExecuteFromRole =
    canApprove && (statusQuery.data ? Boolean(statusQuery.data.can_execute) : true);
  const canSubmit =
    Boolean(selectedAgentActive) &&
    llmConfigured &&
    canExecuteFromRole &&
    !executeMutation.isPending;

  const activeRun = useMemo(() => {
    if (history.length === 0) return null;
    return history.find((item) => item.run_id === selectedRunId) || history[0];
  }, [history, selectedRunId]);

  const submitPrompt = async (targetPrompt) => {
    const cleaned = String(targetPrompt ?? promptText).trim();
    if (!cleaned || !selectedAgent || !selectedAgentActive) return;

    if (!canExecuteFromRole) {
      toast.warning(
        'Insufficient permissions',
        'Only approver or super_admin roles can execute prompts in Agent Playground.'
      );
      return;
    }
    if (!llmConfigured) {
      toast.error(
        'LLM not configured',
        'Set CHAPERONE_LLM_API_KEY in backend/.env before submitting prompts.'
      );
      return;
    }

    const submission = {
      agentId: selectedAgent.id,
      agentName: selectedAgent.name,
      prompt: cleaned,
    };
    setLastSubmission(submission);
    setPendingSubmission(submission);
    setExecutionError(null);

    try {
      const result = await executeMutation.mutateAsync({
        agentId: selectedAgent.id,
        prompt: cleaned,
      });
      setHistory((prev) => [result, ...prev]);
      setSelectedRunId(result.run_id);
      setPendingSubmission(null);
    } catch (err) {
      setPendingSubmission(null);
      setExecutionError(err);
      toast.error('Execution error', err.message);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!canSubmit || !promptText.trim()) return;
    submitPrompt(promptText);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) {
      e.preventDefault();
      if (canSubmit && promptText.trim()) {
        submitPrompt(promptText);
      }
    }
  };

  const handleRetryLast = () => {
    if (!lastSubmission) return;
    submitPrompt(lastSubmission.prompt);
  };

  return (
    <div className="space-y-5">
      {/* Intro & Runtime Strip */}
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <p className="max-w-3xl text-sm text-ink-secondary">
          Submit natural-language prompts to an active agent. All model tool calls route exclusively
          through Chaperone MCP, deterministic policy checks, human approvals, and independent verification.
        </p>

        <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-panel border border-hairline bg-surface px-3.5 py-2 text-xs">
          <Cpu className="h-3.5 w-3.5 text-accent-text shrink-0" aria-hidden="true" />
          {statusQuery.isLoading ? (
            <span className="text-ink-secondary">Checking LLM status...</span>
          ) : statusQuery.isError ? (
            <Badge tone="danger">LLM Status Unavailable</Badge>
          ) : statusQuery.data?.llm_configured ? (
            <>
              <Badge tone="success">
                Real LLM · {statusQuery.data.provider}
              </Badge>
              <span className="font-mono text-ink" title={statusQuery.data.model}>
                {statusQuery.data.model}
              </span>
            </>
          ) : (
            <Badge tone="warning">LLM Not Configured (backend/.env)</Badge>
          )}
        </div>
      </div>

      {!canExecuteFromRole && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-panel border px-4 py-3 text-xs [background-color:var(--status-warn-bg)] [border-color:var(--status-warn-border)] text-ink"
        >
          <Shield className="h-4 w-4 shrink-0 [color:var(--status-warn-fg)]" aria-hidden="true" />
          <span>
            Signed in as a read-only viewer. Prompt execution requires{' '}
            <strong>approver</strong> or <strong>super_admin</strong> role.
          </span>
        </div>
      )}

      {statusQuery.data && !statusQuery.data.llm_configured && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-panel border px-4 py-3 text-xs [background-color:var(--status-warn-bg)] [border-color:var(--status-warn-border)] text-ink"
        >
          <span>
            Groq / OpenAI-compatible credentials are not configured. Set{' '}
            <code className="font-mono">CHAPERONE_LLM_API_KEY</code>,{' '}
            <code className="font-mono">CHAPERONE_LLM_BASE_URL</code>, and{' '}
            <code className="font-mono">CHAPERONE_LLM_MODEL</code> in{' '}
            <code className="font-mono">backend/.env</code> and restart the API server.
          </span>
          <Link to="/settings" className="font-medium text-accent-text hover:underline">
            View Settings
          </Link>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Left/Main Column: Agent Selector, Composer, Demo Scenarios, History */}
        <div className="min-w-0 space-y-4 lg:col-span-5">
          {/* Agent Selector */}
          <Card className="min-w-0">
            <CardHeader>
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-accent-text shrink-0" aria-hidden="true" />
                  <span>Agent Selector</span>
                </CardTitle>
                <CardDescription>
                  Only ACTIVE registered agents can be invoked
                </CardDescription>
              </div>
              {agents.length > 0 && (
                <span className="font-mono text-xs text-ink-secondary tabular-nums">
                  {activeAgents.length} active
                  {disabledCount > 0 ? ` · ${disabledCount} disabled` : ''}
                </span>
              )}
            </CardHeader>

            <CardContent className="space-y-3 text-xs">
              {agentsQuery.isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : agentsQuery.isError ? (
                <ErrorState
                  title="Unable to load registered agents"
                  error={agentsQuery.error}
                  onRetry={() => agentsQuery.refetch()}
                />
              ) : agents.length === 0 ? (
                <div className="space-y-2 rounded-panel border border-hairline bg-inset p-3.5">
                  <p className="font-medium text-ink">No registered agents found</p>
                  <p className="text-ink-secondary">
                    Register an active agent and bind policies before submitting prompts.
                  </p>
                  <Link
                    to="/agents"
                    className="inline-flex h-8 items-center rounded-control border border-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-hovertint"
                  >
                    Open Agents Page
                  </Link>
                </div>
              ) : (
                <>
                  <Select
                    id="playground-agent-select"
                    label="Target Agent"
                    value={selectedAgentId}
                    onChange={(e) => setSelectedAgentId(e.target.value)}
                    disabled={executeMutation.isPending}
                  >
                    {activeAgents.length === 0 && (
                      <option value="">No active agents available</option>
                    )}
                    {agents.map((agent) => {
                      const isActive = agent.status === 'active';
                      return (
                        <option key={agent.id} value={agent.id} disabled={!isActive}>
                          {agent.name} ({agent.status.toUpperCase()})
                        </option>
                      );
                    })}
                  </Select>

                  {/* Visible agent status inventory so ACTIVE / DISABLED status is always clear */}
                  <div className="flex flex-wrap gap-1.5">
                    {agents.map((agent) => (
                      <button
                        key={agent.id}
                        type="button"
                        disabled={agent.status !== 'active' || executeMutation.isPending}
                        onClick={() => setSelectedAgentId(agent.id)}
                        title={
                          agent.status === 'active'
                            ? `Select active agent ${agent.name}`
                            : `${agent.name} is DISABLED and cannot be selected`
                        }
                        className={`inline-flex items-center gap-1.5 rounded-control border px-2 py-1 text-xs transition-colors ${
                          agent.id === selectedAgentId
                            ? 'border-[rgb(var(--accent-solid))] bg-accent/10 font-medium text-ink'
                            : agent.status === 'active'
                              ? 'border-hairline bg-inset text-ink hover:bg-hovertint'
                              : 'cursor-not-allowed border-hairline bg-inset text-ink-muted opacity-65'
                        }`}
                      >
                        <span className="max-w-[160px] truncate">{agent.name}</span>
                        <span
                          className={
                            agent.status === 'active'
                              ? 'font-semibold [color:var(--status-allow-fg)]'
                              : 'font-semibold text-ink-muted'
                          }
                        >
                          {agent.status.toUpperCase()}
                        </span>
                      </button>
                    ))}
                  </div>

                  {selectedAgent ? (
                    <div
                      data-testid="selected-agent-details"
                      className="space-y-2 rounded-panel border border-hairline bg-inset p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="truncate font-semibold text-ink">
                          {selectedAgent.name}
                        </span>
                        <div className="flex items-center gap-2">
                          <StatusBadge value={selectedAgent.status} />
                          <Link
                            to={`/agents/${selectedAgent.id}`}
                            className="font-medium text-accent-text hover:underline"
                          >
                            Details →
                          </Link>
                        </div>
                      </div>
                      {selectedAgent.description && (
                        <p className="text-ink-secondary">{selectedAgent.description}</p>
                      )}
                      <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-ink-secondary">
                        <span>prefix={selectedAgent.key_prefix}</span>
                        <span title={selectedAgent.id}>id={shortenId(selectedAgent.id)}</span>
                      </div>
                    </div>
                  ) : (
                    <p
                      role="status"
                      className="rounded-control border px-3 py-2 text-xs [background-color:var(--status-warn-bg)] [border-color:var(--status-warn-border)] text-ink"
                    >
                      No active agents available. Enable an agent in{' '}
                      <Link to="/agents" className="font-medium text-accent-text hover:underline">
                        Agents
                      </Link>{' '}
                      before sending prompts.
                    </p>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {/* Prompt Composer */}
          <Card className="min-w-0">
            <CardHeader>
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-accent-text shrink-0" aria-hidden="true" />
                  <span>Prompt Composer</span>
                </CardTitle>
                <CardDescription>
                  Enter submits · Shift+Enter adds a newline
                </CardDescription>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <form onSubmit={handleFormSubmit} className="space-y-3">
                <Textarea
                  id="playground-prompt"
                  label="Natural-Language Instruction"
                  rows={4}
                  placeholder="Example: Read documents/invoice.txt and summarize its contents."
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  onKeyDown={handleKeyDown}
                  disabled={!selectedAgentActive || !llmConfigured || !canExecuteFromRole || executeMutation.isPending}
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-ink-secondary">
                    MCP authentication runs out-of-band on the server.
                  </span>
                  <div className="flex items-center gap-2">
                    {promptText && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setPromptText('')}
                        disabled={executeMutation.isPending}
                      >
                        Clear
                      </Button>
                    )}
                    <Button
                      type="submit"
                      size="sm"
                      isLoading={executeMutation.isPending}
                      disabled={!canSubmit || !promptText.trim()}
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      Send Prompt
                    </Button>
                  </div>
                </div>
              </form>

              <div className="space-y-2 border-t border-hairline pt-3">
                <p className="text-xs font-medium text-ink-secondary">Example Prompts</p>
                <div className="flex flex-col gap-1.5">
                  {PLAYGROUND_EXAMPLE_PROMPTS.map((example) => (
                    <button
                      key={example}
                      type="button"
                      disabled={!canSubmit}
                      onClick={() => {
                        setPromptText(example);
                        submitPrompt(example);
                      }}
                      className="flex items-center justify-between gap-2 rounded-control border border-hairline bg-inset px-3 py-2 text-left text-xs text-ink transition-colors hover:border-strong hover:bg-hovertint disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      <span className="min-w-0 break-words">{example}</span>
                      <Play className="h-3.5 w-3.5 shrink-0 text-accent-text" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Collapsible Demo Scenarios */}
          <Card className="min-w-0">
            <CardHeader className="py-3">
              <button
                type="button"
                aria-expanded={scenariosOpen}
                onClick={() => setScenariosOpen((prev) => !prev)}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <div className="min-w-0">
                  <CardTitle>Demo Scenarios</CardTitle>
                  <CardDescription>
                    Preconfigured governance walkthroughs validated against live policies
                  </CardDescription>
                </div>
                {scenariosOpen ? (
                  <ChevronDown className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />
                )}
              </button>
            </CardHeader>

            {scenariosOpen && (
              <CardContent className="space-y-3 text-xs">
                <p className="rounded-control border border-hairline bg-inset px-3 py-2 text-ink-secondary">
                  Executes through the live Groq LLM and existing policies without shortcuts or
                  hardcoded outputs. If the model generates a different tool call, the actual gateway
                  decision is shown.
                </p>

                <div className="space-y-2.5">
                  {PLAYGROUND_DEMO_SCENARIOS.map((scenario) => (
                    <div
                      key={scenario.id}
                      className="space-y-2 rounded-panel border border-hairline bg-inset p-3 min-w-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{scenario.label}</span>
                        <StatusBadge value={scenario.expectedDecision} />
                      </div>
                      <p className="text-ink-secondary">{scenario.description}</p>
                      <p className="font-mono text-xs text-ink">
                        Expected: {scenario.expectedPath}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => setPromptText(scenario.prompt)}
                          disabled={executeMutation.isPending}
                        >
                          Load Prompt
                        </Button>
                        <Button
                          size="xs"
                          variant="primary"
                          disabled={!canSubmit}
                          onClick={() => {
                            setPromptText(scenario.prompt);
                            submitPrompt(scenario.prompt);
                          }}
                        >
                          <Play className="h-3 w-3" aria-hidden="true" />
                          Run Scenario
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            )}
          </Card>

          {/* Session Execution History */}
          <Card className="min-w-0">
            <CardHeader>
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2">
                  <History className="h-4 w-4 text-accent-text shrink-0" aria-hidden="true" />
                  <span>Session Execution History</span>
                </CardTitle>
                <CardDescription>
                  Runs submitted during this browser session (persisted in Audit Logs)
                </CardDescription>
              </div>
              <span className="font-mono text-xs text-ink-secondary tabular-nums">
                {history.length} run(s)
              </span>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {history.length === 0 ? (
                <p className="text-ink-secondary">
                  No prompts executed in this session yet.
                </p>
              ) : (
                history.map((run) => {
                  const selected = activeRun?.run_id === run.run_id;
                  return (
                    <button
                      key={run.run_id}
                      type="button"
                      onClick={() => {
                        setExecutionError(null);
                        setSelectedRunId(run.run_id);
                      }}
                      className={`w-full space-y-1.5 rounded-panel border p-3 text-left transition-colors ${
                        selected
                          ? 'border-[rgb(var(--accent-solid))] bg-accent/10'
                          : 'border-hairline bg-inset hover:bg-hovertint'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-ink">{run.agent?.name}</span>
                        <div className="flex items-center gap-1.5">
                          {run.overall_decision && <StatusBadge value={run.overall_decision} />}
                          <StatusBadge
                            value={run.overall_status === 'NO_TOOL_CALLS' ? 'not_executed' : run.overall_status}
                            labelOverride={
                              run.overall_status === 'NO_TOOL_CALLS'
                                ? 'NO TOOL CALLS'
                                : run.overall_status
                            }
                          />
                        </div>
                      </div>
                      <p className="truncate text-ink">{run.prompt}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-ink-secondary">
                        <span>{run.run_id}</span>
                        <span>{formatShortTime(run.completed_at)}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right/Details Column */}
        <div className="min-w-0 lg:col-span-7">
          <PlaygroundResultPanel
            activeRun={activeRun}
            pendingSubmission={pendingSubmission}
            error={executionError}
            onRetry={handleRetryLast}
          />
        </div>
      </div>
    </div>
  );
}
