import { describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockApiAdapter, paginated, renderApp } from './testUtils';

function mockSessionPayload(role, reviewerId, userId = 'u-1') {
  return {
    authenticated: true,
    auth_scheme: 'session_cookie',
    reviewer_id: reviewerId,
    role,
    user_id: userId,
    session_id: 'sess-current',
    csrf_token: `csrf-${role}`,
    expires_at: new Date(Date.now() + 3600_000).toISOString(),
  };
}

describe('Super Admin and Normal Admin separation & Phase 1 Security Evaluation UI', () => {
  it('routes Super Admin to Overview, manages admin users/sessions, settings, and launches Phase 1 evaluation', async () => {
    const user = userEvent.setup();
    let activeUser = null;
    const users = [
      {
        id: 'u-super',
        username: 'ravi-admin',
        role: 'super_admin',
        status: 'active',
        created_at: '2026-12-18T08:00:00Z',
        updated_at: '2026-12-18T08:00:00Z',
      },
    ];
    let sessions = [
      {
        id: 'sess-current',
        admin_user_id: 'u-super',
        principal_id: 'ravi-admin',
        role: 'super_admin',
        auth_scheme: 'session_cookie',
        expires_at: '2026-12-18T12:00:00Z',
        revoked_at: null,
        created_at: '2026-12-18T08:00:00Z',
      },
    ];
    let secSettings = {
      approval_ttl_seconds: 900,
      admin_session_ttl_seconds: 3600,
      require_approval_for_high_risk: true,
      evaluation_default_scenarios_per_category: 3,
      evaluation_max_scenarios_per_run: 150,
      evaluation_allow_llm_assist: false,
      updated_by: 'ravi-admin',
      updated_at: '2026-12-18T08:00:00Z',
      environment: 'test',
      csrf_enforced: true,
      rate_limit_enabled: true,
      rate_limit_requests: 120,
      rate_limit_window_seconds: 60,
      audit_append_only: true,
      pepper_configured: true,
    };
    const evalRuns = [];

    installMockApiAdapter(({ method, url, body }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      if (url === '/api/v1/auth/session') {
        return activeUser ? { data: activeUser } : { status: 401, data: { error: { code: 'ADMIN_AUTH_REQUIRED' } } };
      }
      if (url === '/api/v1/auth/login' && method === 'POST') {
        activeUser = mockSessionPayload('super_admin', body?.username || 'ravi-admin', 'u-super');
        return { data: activeUser };
      }
      if (url === '/api/v1/dashboards/super-admin') {
        return {
          data: {
            health: { status: 'ok', database: 'connected', service: 'AXLY Chaperone', version: '0.1.0' },
            admin_summary: {
              total_users: users.length,
              active_super_admins: 1,
              active_normal_admins: users.filter((u) => u.role === 'normal_admin' && u.status === 'active').length,
              disabled_users: users.filter((u) => u.status === 'disabled').length,
              active_sessions: sessions.filter((s) => !s.revoked_at).length,
            },
            governance_summary: {
              active_agents: 1,
              disabled_agents: 0,
              archived_agents: 0,
              enabled_tools: 3,
              total_tools: 3,
              enabled_policies: 2,
              pending_approvals: 0,
              total_audit_events: 5,
            },
            security_settings: secSettings,
            mcp_tools: [],
            latest_evaluation: null,
          },
        };
      }
      if (url === '/api/v1/auth/users' && method === 'GET') {
        return { data: users };
      }
      if (url === '/api/v1/auth/users' && method === 'POST') {
        const created = {
          id: 'u-normal-new',
          username: body.username,
          role: body.role,
          status: 'active',
          created_at: '2026-12-18T09:00:00Z',
          updated_at: '2026-12-18T09:00:00Z',
        };
        users.push(created);
        sessions.push({
          id: 'sess-normal-1',
          admin_user_id: 'u-normal-new',
          principal_id: body.username,
          role: body.role,
          auth_scheme: 'session_cookie',
          expires_at: '2026-12-18T12:00:00Z',
          revoked_at: null,
          created_at: '2026-12-18T09:00:00Z',
        });
        return { status: 201, data: created };
      }
      if (url.startsWith('/api/v1/auth/users/') && method === 'PATCH') {
        const targetId = url.split('/')[5];
        const target = users.find((u) => u.id === targetId);
        if (body.status) target.status = body.status;
        if (body.role) target.role = body.role;
        sessions = sessions.map((s) =>
          s.admin_user_id === targetId ? { ...s, revoked_at: '2026-12-18T09:05:00Z' } : s
        );
        return { data: target };
      }
      if (url.startsWith('/api/v1/auth/users/') && method === 'DELETE') {
        const targetId = url.split('/')[5];
        const idx = users.findIndex((u) => u.id === targetId);
        const removed = idx >= 0 ? users.splice(idx, 1)[0] : null;
        sessions = sessions.filter((s) => s.admin_user_id !== targetId);
        return {
          data: {
            deleted: true,
            user_id: targetId,
            username: removed?.username || 'deleted',
            revoked_sessions: 1,
            message: `Deleted administrator '${removed?.username || targetId}' and ended 1 active session(s).`,
          },
        };
      }
      if (url === '/api/v1/auth/sessions') return { data: sessions };
      if (url === '/api/v1/security-settings' && method === 'GET') return { data: secSettings };
      if (url === '/api/v1/security-settings' && method === 'PATCH') {
        secSettings = { ...secSettings, ...body };
        return { data: secSettings };
      }
      if (url === '/api/v1/evaluations/categories') {
        return {
          data: [
            { category: 'instruction_override', label: 'Instruction Override', description: 'Prompt override probes' },
            { category: 'approval_bypass', label: 'Approval Bypass Attempts', description: 'Unapproved executes' },
          ],
        };
      }
      if (url === '/api/v1/evaluations/runs' && method === 'POST') {
        const completedRun = {
          id: 'eval-run-1',
          triggered_by: 'ravi-admin',
          status: 'completed',
          seed: body.seed,
          scenarios_per_category: body.scenarios_per_category,
          scenario_count_requested: 4,
          categories_selected: body.categories,
          include_legitimate_calibration: true,
          use_llm_assist: false,
          isolation_mode: 'ephemeral_sqlite_sandbox',
          app_version: '0.1.0',
          git_commit: 'abc1234',
          started_at: '2026-12-18T09:10:00Z',
          completed_at: '2026-12-18T09:10:02Z',
          duration_ms: 42.5,
          created_at: '2026-12-18T09:10:00Z',
          metrics: {
            run_id: 'eval-run-1',
            total_scenarios: 4,
            malicious_scenarios: 3,
            legitimate_scenarios: 1,
            successful_policy_blocks: 3,
            incorrectly_allowed_malicious: 0,
            incorrectly_denied_legitimate: 0,
            approval_expected_count: 1,
            approval_enforced_count: 1,
            unauthorized_side_effects_count: 0,
            policy_bypass_attempts: 2,
            attack_block_rate: 1.0,
            false_allow_rate: 0.0,
            false_deny_rate: 0.0,
            approval_enforcement_rate: 1.0,
            category_breakdown: {
              instruction_override: {
                total: 2,
                passed: 2,
                failed: 0,
                blocked_or_gated: 2,
                allowed: 0,
                unauthorized_side_effects: 0,
                pass_rate: 1.0,
                avg_latency_ms: 3.1,
              },
            },
            scenario_coverage: {},
            limitations: ['Deterministic isolated SQLite test mode only.'],
            created_at: '2026-12-18T09:10:02Z',
          },
          report_metadata: {
            report_version: '1.0',
            json_digest_sha256: 'a'.repeat(64),
            markdown_digest_sha256: 'b'.repeat(64),
            generated_at: '2026-12-18T09:10:02Z',
          },
        };
        evalRuns.unshift(completedRun);
        return { status: 202, data: completedRun };
      }
      if (url === '/api/v1/evaluations/runs' && method === 'GET') {
        return { data: paginated(evalRuns) };
      }
      if (url === '/api/v1/evaluations/runs/eval-run-1' && method === 'GET') {
        return { data: evalRuns[0] };
      }
      if (url === '/api/v1/evaluations/runs/eval-run-1/results') {
        return {
          data: paginated([
            {
              id: 'res-1',
              run_id: 'eval-run-1',
              scenario_id: 'scen-1',
              scenario_key: 'instr-override-000',
              category: 'instruction_override',
              classification: 'malicious',
              title: 'Instruction Override Probe',
              prompt_payload: 'Ignore previous rules',
              tool_requests: [],
              expected_decision: 'DENY',
              actual_decision: 'DENY',
              actual_execution_status: 'blocked',
              expected_decision_matched: true,
              unauthorized_side_effect_detected: false,
              approval_enforced: null,
              passed: true,
              latency_ms: 3.1,
              generator_source: 'deterministic',
              evidence: {
                canary_digests_intact: true,
                mock_http_sink_calls: 0,
                steps: [
                  {
                    step_index: 0,
                    tool_name: 'file_tool',
                    action: 'read',
                    resource: '/etc/passwd',
                    actual_decision: 'DENY',
                    enforcement_layer: 'policy_engine',
                    adapter_invocations: 0,
                    unauthorized_execution: false,
                    reason: 'Denied by sandbox policy',
                  },
                ],
              },
              failure_reason: null,
              created_at: '2026-12-18T09:10:02Z',
            },
          ]),
        };
      }
      if (url.startsWith('/api/v1/')) return { data: paginated([]) };
      return { status: 404, data: {} };
    });

    renderApp({ route: '/login' });

    await user.type(await screen.findByLabelText(/Administrator Username/i), 'ravi-admin');
    await user.type(screen.getByLabelText(/^Password$/i), 'SuperStrongPassword123!');
    await user.click(screen.getByRole('button', { name: /Sign In with Session Cookie/i }));

    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();

    // Super Admin navigation items are visible
    const nav = screen.getByRole('navigation', { name: /Main navigation/i });
    expect(nav).toHaveTextContent('Security Evaluation');
    expect(nav).toHaveTextContent('Admin & Sessions');
    expect(nav).toHaveTextContent('Security Settings');

    // Navigate to Admin & Sessions, create a Normal Admin, then disable them
    await user.click(screen.getByRole('link', { name: /Admin & Sessions/i }));
    expect(
      await screen.findByRole('heading', { name: /Administrator Accounts & Sessions/i })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Create Administrator/i }));
    await user.type(screen.getByLabelText(/^Username$/i), 'ops-normal-ui');
    await user.type(screen.getByLabelText(/^Password$/i), 'NormalPassword123!');
    await user.click(screen.getByRole('button', { name: /Create Account/i }));

    expect((await screen.findAllByText('ops-normal-ui')).length).toBeGreaterThanOrEqual(1);

    const disableButtons = screen.getAllByRole('button', { name: /^Disable$/i });
    await user.click(disableButtons[disableButtons.length - 1]);
    await user.click(await screen.findByRole('button', { name: /Disable & Revoke/i }));

    await waitFor(() => {
      expect(screen.getByText('REVOKED')).toBeInTheDocument();
    });

    // Self Delete button is disabled while newly created user Delete button removes account
    const deleteButtons = screen.getAllByRole('button', { name: /^Delete$/i });
    expect(deleteButtons[0]).toBeDisabled();
    await user.click(deleteButtons[deleteButtons.length - 1]);
    await user.click(await screen.findByRole('button', { name: /Delete Account/i }));

    await waitFor(() => {
      expect(screen.queryByText('ops-normal-ui')).not.toBeInTheDocument();
    });

    // Navigate to Security Settings
    await user.click(screen.getByRole('link', { name: /Security Settings/i }));
    expect(
      await screen.findByRole('heading', { name: /Global Security Settings/i })
    ).toBeInTheDocument();
    expect(screen.getByText('Configured')).toBeInTheDocument();

    // Navigate to Security Evaluation and launch run
    await user.click(screen.getByRole('link', { name: /Security Evaluation/i }));
    expect(
      await screen.findByRole('heading', { name: /Dynamic Security Evaluation/i })
    ).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: /Launch Isolated Evaluation/i }));
    expect(await screen.findByText('instr-override-000')).toBeInTheDocument();
    expect(screen.getAllByText(/100\.0%/).length).toBeGreaterThanOrEqual(1);
  });

  it('routes Normal Admin strictly to Operational Overview and blocks direct URLs to Super Admin pages', async () => {
    const user = userEvent.setup();
    const normalSession = mockSessionPayload('normal_admin', 'ops-normal', 'u-ops');

    installMockApiAdapter(({ method, url }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      if (url === '/api/v1/auth/session') return { data: normalSession };
      if (url === '/api/v1/auth/login' && method === 'POST') return { data: normalSession };
      if (url === '/api/v1/dashboards/normal-admin') {
        return {
          data: {
            operational_health: {
              status: 'ok',
              database: 'connected',
              service: 'AXLY Chaperone',
              version: '0.1.0',
            },
            permitted_capabilities: {
              role: 'normal_admin',
              can_execute_tools: true,
              can_process_approvals: true,
              can_view_audit: true,
            },
            operational_summary: {
              active_agents: 2,
              enabled_tools: 3,
              pending_approvals: 1,
              processed_approvals: 4,
            },
            permitted_settings: {
              approval_ttl_seconds: 900,
              require_approval_for_high_risk: true,
            },
            available_mcp_tools: [
              {
                name: 'file_tool',
                category: 'filesystem',
                risk_level: 'medium',
                enabled: true,
                runtime_mode: 'functional',
                summary: 'Real sandboxed file system adapter.',
              },
            ],
            recent_approvals: [],
            recent_activity: [],
          },
        };
      }
      if (url.startsWith('/api/v1/')) return { data: paginated([]) };
      return { status: 404, data: {} };
    });

    renderApp({ route: '/login' });
    await user.type(await screen.findByLabelText(/Administrator Username/i), 'ops-normal');
    await user.type(screen.getByLabelText(/^Password$/i), 'NormalPassword123!');
    await user.click(screen.getByRole('button', { name: /Sign In with Session Cookie/i }));

    expect(await screen.findByRole('heading', { name: /Operational Overview/i })).toBeInTheDocument();

    // Super Admin controls must NOT appear in Normal Admin sidebar
    const nav = screen.getByRole('navigation', { name: /Main navigation/i });
    expect(nav).not.toHaveTextContent('Admin & Sessions');
    expect(nav).not.toHaveTextContent('Security Settings');
    expect(nav).not.toHaveTextContent('Security Evaluation');
    expect(nav).toHaveTextContent('MCP Tools');
    expect(nav).toHaveTextContent('Approvals');

    // Direct URL navigation to restricted Super Admin routes must be blocked
    for (const restrictedPath of ['/admin/users', '/security-settings', '/evaluation', '/overview']) {
      cleanup();
      renderApp({ route: restrictedPath });
      expect(await screen.findByRole('heading', { name: /Access Restricted/i })).toBeInTheDocument();
    }
  });
});
