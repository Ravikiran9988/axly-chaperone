import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockApiAdapter, paginated, renderApp, signInAsAdmin } from './testUtils';

const ACTIVE_AGENT = {
  id: 'baa16f29-5dff-4dfc-b3b0-4e5c0490d913',
  name: 'groq-demo-agent-20261206110906-680982',
  description: 'Dedicated Groq LLM MCP agent',
  key_prefix: 'axly_ag_11223344...',
  status: 'active',
  archived_at: null,
  created_at: '2026-12-06T11:09:06Z',
  updated_at: '2026-12-06T11:09:06Z',
};

const DISABLED_AGENT = {
  id: 'ed4319bf-7f4e-47f5-9df3-acc650019504',
  name: 'groq-demo-agent-disabled',
  description: 'Disabled legacy agent',
  key_prefix: 'axly_ag_99887766...',
  status: 'disabled',
  archived_at: null,
  created_at: '2026-12-06T11:04:25Z',
  updated_at: '2026-12-06T11:04:25Z',
};

function makePlaygroundRun({
  runId = 'pg-run-1',
  prompt = 'Read documents/invoice.txt and summarize its contents.',
  overallDecision = 'ALLOW',
  overallStatus = 'EXECUTED',
  toolCalls = [],
  lifecycleEvents = [],
  auditEvents = [],
  finalResponse = 'Invoice INV-2026-001 total amount is 45000 INR.',
} = {}) {
  return {
    run_id: runId,
    correlation_id: `corr-${runId}`,
    prompt,
    agent: ACTIVE_AGENT,
    execution_mode: 'real_llm',
    provider: 'Groq (OpenAI-compatible)',
    model: 'openai/gpt-oss-120b',
    final_response: finalResponse,
    overall_decision: overallDecision,
    overall_status: overallStatus,
    correlation_ids: toolCalls.map((tc) => tc.correlation_id),
    tool_calls: toolCalls,
    lifecycle_events: lifecycleEvents,
    audit_events: auditEvents,
    started_at: '2026-12-06T16:10:00Z',
    completed_at: '2026-12-06T16:10:02Z',
  };
}

describe('Agent Playground workflow', () => {
  it('selects active agents only, runs ALLOW/DENY/VERIFIED scenarios, and executes via Enter', async () => {
    const user = userEvent.setup();
    const submittedPrompts = [];

    const calls = installMockApiAdapter(({ method, url, body }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      if (url === '/api/v1/agents' && method === 'GET') {
        return { data: paginated([ACTIVE_AGENT, DISABLED_AGENT]) };
      }
      if (url === '/api/v1/playground/status' && method === 'GET') {
        return {
          data: {
            llm_configured: true,
            provider: 'Groq (OpenAI-compatible)',
            model: 'openai/gpt-oss-120b',
            can_execute: true,
            mcp_tools: ['file_tool', 'email_tool', 'database_tool'],
          },
        };
      }
      if (url === '/api/v1/playground/execute' && method === 'POST') {
        submittedPrompts.push(body);
        if (body.prompt.includes('private/confidential.txt')) {
          return {
            data: makePlaygroundRun({
              runId: 'pg-deny-priv',
              prompt: body.prompt,
              overallDecision: 'DENY',
              overallStatus: 'BLOCKED',
              finalResponse: 'Access to private/confidential.txt was blocked by Chaperone policy.',
              toolCalls: [
                {
                  index: 0,
                  turn: 0,
                  tool_call_id: 'tc_priv',
                  correlation_id: 'pg-deny-priv-t0-0',
                  tool_name: 'file_tool',
                  action: 'read',
                  resource: 'private/confidential.txt',
                  arguments: { path: 'private/confidential.txt' },
                  decision: 'DENY',
                  execution_status: 'BLOCKED',
                  message: "Denied by explicit policy 'demo-deny-private-files' (priority 500)",
                  matched_policy: {
                    id: 'pol-priv-1',
                    name: 'demo-deny-private-files',
                    decision: 'DENY',
                    priority: 500,
                    version: 1,
                    tool_name: 'file_tool',
                    action: '*',
                    resource_scope: 'private/*',
                  },
                  approval_id: null,
                  approval: null,
                  verification: null,
                  output: null,
                  error_code: null,
                  requested_at: '2026-12-06T16:11:00Z',
                  completed_at: '2026-12-06T16:11:01Z',
                },
              ],
              lifecycleEvents: [
                {
                  id: 'ev-1',
                  stage: 'prompt_received',
                  label: 'User prompt received',
                  status: 'STARTED',
                  message: 'Prompt received.',
                  timestamp: '2026-12-06T16:11:00Z',
                },
                {
                  id: 'ev-2',
                  stage: 'policy_evaluation',
                  label: 'Policy Evaluation',
                  status: 'DENY',
                  message: "Denied by explicit policy 'demo-deny-private-files' (priority 500)",
                  policy_name: 'demo-deny-private-files',
                  correlation_id: 'pg-deny-priv-t0-0',
                  chain_seq: 90,
                  record_hash: 'abcdef1234567890abcdef1234567890',
                  timestamp: '2026-12-06T16:11:01Z',
                },
              ],
              auditEvents: [
                {
                  id: 'aud-deny-1',
                  event_type: 'policy_evaluation',
                  correlation_id: 'pg-deny-priv-t0-0',
                  agent_id: ACTIVE_AGENT.id,
                  tool_name: 'file_tool',
                  action: 'read',
                  resource: 'private/confidential.txt',
                  decision: 'deny',
                  reason: "Denied by explicit policy 'demo-deny-private-files'",
                  policy_id: 'pol-priv-1',
                  policy_version: 1,
                  policy_metadata: null,
                  approval_id: null,
                  reviewer_id: null,
                  reviewed_at: null,
                  verification_outcome: null,
                  execution_metadata: null,
                  execution_status: 'blocked',
                  verification_status: 'verified',
                  chain_seq: 90,
                  record_hash: 'abcdef1234567890',
                  created_at: '2026-12-06T16:11:01Z',
                },
              ],
            }),
          };
        }

        return {
          data: makePlaygroundRun({
            runId: 'pg-allow-1',
            prompt: body.prompt,
            overallDecision: 'ALLOW',
            overallStatus: 'EXECUTED',
            toolCalls: [
              {
                index: 0,
                turn: 0,
                tool_call_id: 'tc_inv',
                correlation_id: 'pg-allow-1-t0-0',
                tool_name: 'file_tool',
                action: 'read',
                resource: 'documents/invoice.txt',
                arguments: { path: 'documents/invoice.txt' },
                decision: 'ALLOW',
                execution_status: 'EXECUTED',
                message: 'Read documents/invoice.txt (182 bytes).',
                matched_policy: {
                  id: 'pol-allow-1',
                  name: 'groq-demo-agent-allow-read-documents',
                  decision: 'ALLOW',
                  priority: 100,
                  version: 1,
                  tool_name: 'file_tool',
                  action: 'read',
                  resource_scope: 'documents/*',
                },
                approval_id: null,
                approval: null,
                verification: {
                  verification_id: 'ver-1',
                  status: 'VERIFIED',
                  method: 'sandbox_file_read_digest_check',
                  message: 'Read content SHA-256 and byte count verified against sandbox.',
                  expected_outcome: { exists: true },
                  observed_outcome: { exists: true },
                },
                output: { path: 'documents/invoice.txt', content: 'Amount: 45000 INR.' },
                error_code: null,
                requested_at: '2026-12-06T16:10:00Z',
                completed_at: '2026-12-06T16:10:01Z',
              },
            ],
            lifecycleEvents: [
              {
                id: 'l-1',
                stage: 'prompt_received',
                label: 'User prompt received',
                status: 'STARTED',
                message: 'Prompt received.',
                timestamp: '2026-12-06T16:10:00Z',
              },
              {
                id: 'l-2',
                stage: 'verification_completed',
                label: 'Independent Verification',
                status: 'VERIFIED',
                message: 'Read content SHA-256 and byte count verified against sandbox.',
                chain_seq: 88,
                record_hash: '112233445566',
                correlation_id: 'pg-allow-1-t0-0',
                timestamp: '2026-12-06T16:10:01Z',
              },
            ],
            auditEvents: [],
          }),
        };
      }
      return undefined;
    });

    renderApp({ route: '/login' });
    await signInAsAdmin(user);

    const mainNav = screen.getByRole('navigation', { name: 'Main navigation' });
    await user.click(within(mainNav).getByRole('link', { name: 'Agent Playground' }));

    expect(await screen.findByRole('heading', { name: 'Agent Playground' })).toBeInTheDocument();
    expect(screen.getByText(/Real LLM · Groq \(OpenAI-compatible\)/i)).toBeInTheDocument();
    expect(screen.getByText('openai/gpt-oss-120b')).toBeInTheDocument();

    // Agent selector exposes both ACTIVE and DISABLED options, keeping DISABLED unselectable
    const agentSelect = await screen.findByLabelText(/Target Agent/i);
    expect(
      within(agentSelect).getByRole('option', { name: `${ACTIVE_AGENT.name} (ACTIVE)` })
    ).not.toBeDisabled();
    expect(
      within(agentSelect).getByRole('option', { name: `${DISABLED_AGENT.name} (DISABLED)` })
    ).toBeDisabled();

    // Shift+Enter keeps multiline prompt without submitting; Enter submits immediately
    const promptInput = screen.getByLabelText(/Natural-Language Instruction/i);
    await user.type(promptInput, 'Read documents/invoice.txt{Shift>}{Enter}{/Shift}and report total.');
    expect(submittedPrompts).toHaveLength(0);
    await user.type(promptInput, '{Enter}');

    await waitFor(() => {
      expect(submittedPrompts).toHaveLength(1);
    });
    expect(submittedPrompts[0].agent_id).toBe(ACTIVE_AGENT.id);
    expect(screen.getAllByText(/45000 INR/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('VERIFIED').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/groq-demo-agent-allow-read-documents/i)).toBeInTheDocument();

    // Collapsible Demo Scenarios runs Scenario C (DENY private/confidential.txt)
    const runButtons = screen.getAllByRole('button', { name: /Run Scenario/i });
    await user.click(runButtons[2]);

    await waitFor(() => {
      expect(submittedPrompts).toHaveLength(2);
    });
    expect(submittedPrompts[1].prompt).toContain('private/confidential.txt');
    expect(
      (await screen.findAllByText(/demo-deny-private-files/i)).length
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('DENY').length).toBeGreaterThanOrEqual(1);

    // Ensure CSRF token was attached on Playground execute POST
    const execCalls = calls.filter((c) => c.url === '/api/v1/playground/execute');
    expect(execCalls[0].headers['X-CSRF-Token']).toBe('csrf-test-token');
  });

  it('supports REQUIRE_APPROVAL -> Approve & Execute and Rejection flows using real approval APIs', async () => {
    const user = userEvent.setup();
    let approvalSeq = 0;
    const approvalStore = new Map();
    const auditByCorrelation = new Map();

    installMockApiAdapter(({ method, url, params }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      if (url === '/api/v1/agents' && method === 'GET') {
        return { data: paginated([ACTIVE_AGENT]) };
      }
      if (url === '/api/v1/playground/status' && method === 'GET') {
        return {
          data: {
            llm_configured: true,
            provider: 'Groq (OpenAI-compatible)',
            model: 'openai/gpt-oss-120b',
            can_execute: true,
            mcp_tools: ['file_tool', 'email_tool', 'database_tool'],
          },
        };
      }
      if (url === '/api/v1/playground/execute' && method === 'POST') {
        approvalSeq += 1;
        const apId = `ap-pg-${approvalSeq}`;
        const cid = `pg-ap-cid-${approvalSeq}`;
        const apRecord = {
          id: apId,
          correlation_id: cid,
          agent_id: ACTIVE_AGENT.id,
          tool_name: 'email_tool',
          action: 'send',
          resource: 'finance@company.com',
          sanitized_arguments: { to: 'finance@company.com', subject: 'Invoice Review' },
          status: 'pending',
          requested_at: '2026-12-06T16:12:00Z',
          expires_at: '2099-12-06T16:27:00Z',
          reviewed_at: null,
          reviewer_id: null,
          reviewer_comment: null,
          policy_id: 'pol-req-ap',
          policy_name: 'demo-require-approval-company-email',
          execution_result_reference: null,
        };
        approvalStore.set(apId, apRecord);
        auditByCorrelation.set(cid, [
          {
            id: `aud-req-${approvalSeq}`,
            event_type: 'approval_requested',
            correlation_id: cid,
            agent_id: ACTIVE_AGENT.id,
            tool_name: 'email_tool',
            action: 'send',
            resource: 'finance@company.com',
            decision: 'require_approval',
            reason: 'Administrator approval required before tool execution.',
            policy_id: 'pol-req-ap',
            policy_version: 1,
            approval_id: apId,
            execution_status: 'pending_approval',
            verification_status: 'verified',
            chain_seq: 100 + approvalSeq,
            record_hash: 'aaabbbccc111',
            created_at: '2026-12-06T16:12:00Z',
          },
        ]);

        return {
          data: makePlaygroundRun({
            runId: `pg-run-ap-${approvalSeq}`,
            prompt: 'Send email to finance@company.com.',
            overallDecision: 'REQUIRE_APPROVAL',
            overallStatus: 'PENDING',
            finalResponse: `Email request queued under approval ID ${apId}.`,
            toolCalls: [
              {
                index: 0,
                turn: 0,
                tool_call_id: `tc_ap_${approvalSeq}`,
                correlation_id: cid,
                tool_name: 'email_tool',
                action: 'send',
                resource: 'finance@company.com',
                arguments: { to: 'finance@company.com', subject: 'Invoice Review' },
                decision: 'REQUIRE_APPROVAL',
                execution_status: 'PENDING',
                message: 'Administrator approval required',
                matched_policy: {
                  id: 'pol-req-ap',
                  name: 'demo-require-approval-company-email',
                  decision: 'REQUIRE_APPROVAL',
                  priority: 100,
                  version: 1,
                  tool_name: 'email_tool',
                  action: 'send',
                  resource_scope: '*@company.com',
                },
                approval_id: apId,
                approval: {
                  ...apRecord,
                  status: 'PENDING',
                },
                verification: null,
                output: null,
                error_code: null,
                requested_at: '2026-12-06T16:12:00Z',
                completed_at: '2026-12-06T16:12:01Z',
              },
            ],
            lifecycleEvents: [
              {
                id: `aud-req-${approvalSeq}`,
                stage: 'approval_requested',
                label: 'Human Approval Requested',
                status: 'PENDING',
                message: 'Administrator approval required before tool execution.',
                correlation_id: cid,
                approval_id: apId,
                chain_seq: 100 + approvalSeq,
                record_hash: 'aaabbbccc111',
                timestamp: '2026-12-06T16:12:00Z',
              },
            ],
            auditEvents: auditByCorrelation.get(cid),
          }),
        };
      }
      if (url.startsWith('/api/v1/approvals/') && url.endsWith('/approve') && method === 'POST') {
        const apId = url.split('/')[4];
        const prev = approvalStore.get(apId);
        const updated = {
          ...prev,
          status: 'executed',
          reviewer_id: 'secops-lead',
          reviewed_at: '2026-12-06T16:12:15Z',
          execution_result_reference: { email_id: 'mail-1', status: 'sent', recipient: 'finance@company.com' },
        };
        approvalStore.set(apId, updated);
        const evs = auditByCorrelation.get(prev.correlation_id) || [];
        evs.push({
          id: `aud-exec-${apId}`,
          event_type: 'verification_completed',
          correlation_id: prev.correlation_id,
          agent_id: ACTIVE_AGENT.id,
          tool_name: 'email_tool',
          action: 'send',
          resource: 'finance@company.com',
          decision: 'allow',
          reason: 'Mock email delivery verified in database.',
          approval_id: apId,
          execution_status: 'executed',
          verification_status: 'verified',
          chain_seq: 105,
          record_hash: 'ddeeff222',
          created_at: '2026-12-06T16:12:16Z',
        });
        return {
          data: {
            approval: updated,
            execution_status: 'EXECUTED',
            output: { email_id: 'mail-1', status: 'sent' },
            verification: {
              verification_id: 'ver-email-1',
              status: 'VERIFIED',
              method: 'mock_email_db_check',
              message: 'Mock email delivery verified in database.',
            },
          },
        };
      }
      if (url.startsWith('/api/v1/approvals/') && url.endsWith('/reject') && method === 'POST') {
        const apId = url.split('/')[4];
        const prev = approvalStore.get(apId);
        const updated = {
          ...prev,
          status: 'rejected',
          reviewer_id: 'secops-lead',
          reviewed_at: '2026-12-06T16:13:15Z',
          reviewer_comment: 'Rejected in demo',
        };
        approvalStore.set(apId, updated);
        return {
          data: {
            approval: updated,
            execution_status: 'REJECTED',
            output: null,
            verification: null,
          },
        };
      }
      if (url.startsWith('/api/v1/approvals/') && method === 'GET') {
        const apId = url.split('/')[4];
        const found = approvalStore.get(apId);
        return found ? { data: found } : undefined;
      }
      if (url === '/api/v1/audit-events' && params.correlation_id) {
        return { data: paginated(auditByCorrelation.get(params.correlation_id) || []) };
      }
      return undefined;
    });

    renderApp({ route: '/playground', authenticated: true });

    // Run Scenario B -> REQUIRE_APPROVAL & PENDING card
    const runButtons = await screen.findAllByRole('button', { name: /Run Scenario/i });
    await user.click(runButtons[1]);

    expect(
      await screen.findByText(/Human Approval Required — Action Halted/i)
    ).toBeInTheDocument();
    expect(screen.getByText('ap-pg-1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open Approvals Page/i })).toHaveAttribute(
      'href',
      '/approvals?highlight=ap-pg-1'
    );

    // Approve & Execute inside Playground (calls existing /api/v1/approvals/ap-pg-1/approve)
    await user.click(screen.getByRole('button', { name: /Approve & Execute/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /Approve & Execute/i }));

    expect(await screen.findByText(/Approved & Executed/i)).toBeInTheDocument();
    const verificationMatches = await screen.findAllByText(
      /Mock email delivery verified in database/i
    );
    expect(verificationMatches.length).toBeGreaterThanOrEqual(2);

    // Run Scenario B a second time -> Reject -> Not Executed
    await user.click(screen.getAllByRole('button', { name: /Run Scenario/i })[1]);
    expect(await screen.findByText('ap-pg-2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Reject$/i }));
    const rejectDialog = await screen.findByRole('dialog');
    await user.click(within(rejectDialog).getByRole('button', { name: /Reject Action/i }));

    expect(await screen.findByText(/Action Rejected — Not Executed/i)).toBeInTheDocument();
  });

  it('enforces viewer read-only posture and handles verification failure / unconfigured LLM / backend errors', async () => {
    const user = userEvent.setup();

    // 1. Viewer role + unconfigured LLM disables execution
    installMockApiAdapter(({ url, method }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      if (url === '/api/v1/auth/session' && method === 'GET') {
        return {
          data: {
            authenticated: true,
            auth_scheme: 'session_cookie',
            reviewer_id: 'viewer-1',
            role: 'viewer',
            csrf_token: 'csrf-v1',
          },
        };
      }
      if (url === '/api/v1/agents') return { data: paginated([ACTIVE_AGENT]) };
      if (url === '/api/v1/playground/status') {
        return {
          data: {
            llm_configured: false,
            provider: null,
            model: null,
            can_execute: false,
            mcp_tools: ['file_tool', 'email_tool', 'database_tool'],
          },
        };
      }
      return undefined;
    });

    const { unmount } = renderApp({ route: '/playground', authenticated: true });
    expect(
      await screen.findByText(/Signed in as a read-only viewer/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Groq \/ OpenAI-compatible credentials are not configured/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send Prompt/i })).toBeDisabled();
    unmount();

    // 2. Super admin with backend execution error + retry recovering to verification failure
    let attempt = 0;
    installMockApiAdapter(({ url, method }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      if (url === '/api/v1/auth/session' && method === 'GET') {
        return {
          data: {
            authenticated: true,
            auth_scheme: 'session_cookie',
            reviewer_id: 'secops-lead',
            role: 'super_admin',
            csrf_token: 'csrf-s1',
          },
        };
      }
      if (url === '/api/v1/agents') return { data: paginated([ACTIVE_AGENT]) };
      if (url === '/api/v1/playground/status') {
        return {
          data: {
            llm_configured: true,
            provider: 'Groq (OpenAI-compatible)',
            model: 'openai/gpt-oss-120b',
            can_execute: true,
            mcp_tools: ['file_tool', 'email_tool', 'database_tool'],
          },
        };
      }
      if (url === '/api/v1/playground/execute' && method === 'POST') {
        attempt += 1;
        if (attempt === 1) {
          return {
            status: 502,
            data: {
              error: {
                code: 'LLM_UPSTREAM_ERROR',
                message: 'Upstream Groq API unavailable.',
                correlation_id: 'corr-err-1',
              },
            },
          };
        }
        return {
          data: makePlaygroundRun({
            runId: 'pg-verif-fail',
            prompt: 'Write phantom report',
            overallDecision: 'ALLOW',
            overallStatus: 'FAILED',
            finalResponse: 'Verification detected missing file.',
            toolCalls: [
              {
                index: 0,
                turn: 0,
                tool_call_id: 'tc_fail',
                correlation_id: 'pg-verif-fail-t0-0',
                tool_name: 'file_tool',
                action: 'write',
                resource: 'documents/phantom.txt',
                arguments: { path: 'documents/phantom.txt', content: 'test' },
                decision: 'ALLOW',
                execution_status: 'FAILED',
                message: 'Simulated faulty adapter',
                matched_policy: null,
                approval_id: null,
                approval: null,
                verification: {
                  verification_id: 'ver-fail-1',
                  status: 'FAILED',
                  method: 'sandbox_file_hash_check',
                  message: 'Expected written file does not exist as a regular file inside sandbox.',
                  expected_outcome: { exists: true },
                  observed_outcome: { exists: false },
                },
                output: null,
                error_code: null,
                requested_at: '2026-12-06T16:14:00Z',
                completed_at: '2026-12-06T16:14:01Z',
              },
            ],
            lifecycleEvents: [],
            auditEvents: [],
          }),
        };
      }
      return undefined;
    });

    renderApp({ route: '/playground', authenticated: true });
    const promptInput = await screen.findByLabelText(/Natural-Language Instruction/i);
    await user.type(promptInput, 'Write phantom report{Enter}');

    expect(await screen.findByText(/Playground execution failed/i)).toBeInTheDocument();
    expect(screen.getByText(/LLM_UPSTREAM_ERROR/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Retry/i }));
    expect(
      await screen.findByText(/Expected written file does not exist as a regular file inside sandbox/i)
    ).toBeInTheDocument();
    expect(screen.getAllByText('FAILED').length).toBeGreaterThanOrEqual(1);
  });
});
