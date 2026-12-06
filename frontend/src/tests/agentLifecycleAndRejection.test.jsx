import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockApiAdapter, paginated, renderApp, signInAsAdmin } from './testUtils';

describe('Agent lifecycle details and approval rejection flows', () => {
  it('views agent details, disables an agent with confirmation, and rejects a pending approval', async () => {
    const user = userEvent.setup();
    const agent = {
      id: 'ag-99999999-9999-9999-9999-999999999999',
      name: 'ops-worker-agent',
      description: 'Runs operational database checks',
      key_prefix: 'axly_ag_99998888...',
      status: 'active',
      created_at: '2026-11-27T09:00:00Z',
      updated_at: '2026-11-27T09:00:00Z',
    };
    const pendingApproval = {
      id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      correlation_id: 'corr-reject-001',
      agent_id: agent.id,
      tool_name: 'email_tool',
      action: 'send',
      resource: 'external@company.com',
      sanitized_arguments: { to: 'external@company.com', subject: 'Test', body: 'Check' },
      status: 'pending',
      requested_at: '2026-11-27T10:00:00Z',
      expires_at: '2099-11-27T10:15:00Z',
      reviewed_at: null,
      reviewer_id: null,
      reviewer_comment: null,
      execution_result_reference: null,
    };

    installMockApiAdapter(({ method, url, body }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      if (url === '/api/v1/agents') return { data: paginated([agent]) };
      if (url === `/api/v1/agents/${agent.id}`) return { data: agent };
      if (url === `/api/v1/agents/${agent.id}/status` && method === 'PATCH') {
        agent.status = body.status;
        return { data: { ...agent } };
      }
      if (url === '/api/v1/approvals') return { data: paginated([pendingApproval]) };
      if (url === `/api/v1/approvals/${pendingApproval.id}`) return { data: pendingApproval };
      if (url === `/api/v1/approvals/${pendingApproval.id}/reject` && method === 'POST') {
        pendingApproval.status = 'rejected';
        pendingApproval.reviewer_comment = body.comment;
        return { data: { approval: pendingApproval, execution_status: 'REJECTED' } };
      }
      return undefined;
    });

    renderApp({ route: '/login' });
    await signInAsAdmin(user);

    const mainNav = screen.getByRole('navigation', { name: 'Main navigation' });
    await user.click(within(mainNav).getByRole('link', { name: 'Agents' }));

    await user.click(await screen.findByRole('link', { name: 'ops-worker-agent' }));
    expect(await screen.findByRole('heading', { name: 'Agent Details' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Disable Agent/i }));
    const confirmModal = await screen.findByRole('dialog');
    await user.click(within(confirmModal).getByRole('button', { name: /Disable Agent/i }));

    await waitFor(() => {
      expect(agent.status).toBe('disabled');
    });

    await user.click(within(mainNav).getByRole('link', { name: /Approvals/i }));
    await user.click(await screen.findByRole('button', { name: /Review/i }));

    await user.type(screen.getByLabelText(/Reviewer Comment/i), 'Out of policy window');
    await user.click(screen.getByRole('button', { name: /Reject Request/i }));

    const rejectConfirm = await screen.findByRole('dialog', { name: /Confirm Rejection/i });
    await user.click(within(rejectConfirm).getByRole('button', { name: /Reject Request/i }));

    await waitFor(() => {
      expect(pendingApproval.status).toBe('rejected');
    });
  });

  it('archives and unarchives agents with confirmation dialogs and Show archived filter', async () => {
    const user = userEvent.setup();
    const agents = [
      {
        id: 'ag-active-1',
        name: 'groq-demo-agent-latest',
        description: 'Active Groq demo agent',
        key_prefix: 'axly_ag_11112222...',
        status: 'active',
        archived_at: null,
        created_at: '2026-12-06T11:09:00Z',
        updated_at: '2026-12-06T11:09:00Z',
      },
      {
        id: 'ag-arch-2',
        name: 'groq-demo-agent-older',
        description: 'Older disabled Groq agent',
        key_prefix: 'axly_ag_33334444...',
        status: 'disabled',
        archived_at: '2026-12-06T11:20:00Z',
        created_at: '2026-12-06T11:04:00Z',
        updated_at: '2026-12-06T11:20:00Z',
      },
    ];

    installMockApiAdapter(({ method, url, params, body }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      if (url === '/api/v1/agents' && method === 'GET') {
        const includeArchived = Boolean(params?.include_archived);
        const visible = agents.filter((a) => {
          if (!includeArchived && a.archived_at) return false;
          if (params?.status && a.status !== params.status) return false;
          return true;
        });
        return { data: paginated(visible) };
      }
      if (url.startsWith('/api/v1/agents/') && url.endsWith('/archive') && method === 'POST') {
        const targetId = url.split('/')[4];
        const target = agents.find((a) => a.id === targetId);
        target.status = 'disabled';
        target.archived_at = '2026-12-06T12:00:00Z';
        return { data: { ...target } };
      }
      if (url.startsWith('/api/v1/agents/') && url.endsWith('/unarchive') && method === 'POST') {
        const targetId = url.split('/')[4];
        const target = agents.find((a) => a.id === targetId);
        target.status = 'disabled';
        target.archived_at = null;
        return { data: { ...target } };
      }
      if (url.startsWith('/api/v1/agents/') && url.endsWith('/status') && method === 'PATCH') {
        const targetId = url.split('/')[4];
        const target = agents.find((a) => a.id === targetId);
        target.status = body.status;
        return { data: { ...target } };
      }
      if (url.startsWith('/api/v1/agents/') && method === 'GET') {
        const targetId = url.split('/')[4];
        return { data: agents.find((a) => a.id === targetId) };
      }
      return undefined;
    });

    renderApp({ route: '/login' });
    await signInAsAdmin(user);

    const mainNav = screen.getByRole('navigation', { name: 'Main navigation' });
    await user.click(within(mainNav).getByRole('link', { name: 'Agents' }));

    // Archived agent is hidden by default
    expect(await screen.findByText('groq-demo-agent-latest')).toBeInTheDocument();
    expect(screen.queryByText('groq-demo-agent-older')).not.toBeInTheDocument();

    // Toggle "Show archived" to reveal archived agents with ARCHIVED badge and timestamp
    await user.click(screen.getByRole('switch', { name: /Show archived/i }));
    expect(await screen.findByText('groq-demo-agent-older')).toBeInTheDocument();
    expect(screen.getByText('ARCHIVED')).toBeInTheDocument();
    expect(screen.getByText(/Archived /i)).toBeInTheDocument();

    // Unarchive the older agent via confirmation dialog -> restores to DISABLED (not active)
    await user.click(screen.getByRole('button', { name: /Unarchive/i }));
    const unarchiveDialog = await screen.findByRole('dialog', { name: /Unarchive Agent\?/i });
    await user.click(within(unarchiveDialog).getByRole('button', { name: /Unarchive Agent/i }));

    await waitFor(() => {
      expect(agents[1].archived_at).toBeNull();
      expect(agents[1].status).toBe('disabled');
    });

    // Archive the active agent via confirmation dialog -> disables it and hides when Show archived unchecked
    await user.click(screen.getByRole('switch', { name: /Show archived/i }));
    const latestRow = (await screen.findByText('groq-demo-agent-latest')).closest('tr');
    await user.click(within(latestRow).getByRole('button', { name: /Archive/i }));
    const archiveDialog = await screen.findByRole('dialog', { name: /Archive Agent\?/i });
    await user.click(within(archiveDialog).getByRole('button', { name: /Archive Agent/i }));

    await waitFor(() => {
      expect(agents[0].status).toBe('disabled');
      expect(agents[0].archived_at).not.toBeNull();
    });
    await waitFor(() => {
      expect(screen.queryByText('groq-demo-agent-latest')).not.toBeInTheDocument();
    });
    expect(screen.getByText('groq-demo-agent-older')).toBeInTheDocument();

    // Open details for an archived agent via Show archived -> displays Archive State & Unarchive button
    await user.click(screen.getByRole('switch', { name: /Show archived/i }));
    await user.click(await screen.findByRole('link', { name: 'groq-demo-agent-latest' }));
    expect(await screen.findByText('Archive State')).toBeInTheDocument();
    expect(screen.getByText('ARCHIVED')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Unarchive Agent/i })).toBeInTheDocument();
  });

  it('hides Archive and Unarchive controls from non-super_admin roles', async () => {
    const user = userEvent.setup();
    const agents = [
      {
        id: 'ag-viewer-1',
        name: 'readonly-agent',
        description: 'Active agent',
        key_prefix: 'axly_ag_55556666...',
        status: 'active',
        archived_at: null,
        created_at: '2026-12-06T11:09:00Z',
        updated_at: '2026-12-06T11:09:00Z',
      },
    ];

    installMockApiAdapter(({ method, url }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      if (url === '/api/v1/auth/login' && method === 'POST') {
        return {
          status: 200,
          data: {
            authenticated: true,
            auth_scheme: 'session_cookie',
            reviewer_id: 'viewer-user',
            role: 'viewer',
            csrf_token: 'csrf-viewer-token',
          },
        };
      }
      if (url === '/api/v1/auth/session' && method === 'GET') {
        return {
          status: 200,
          data: {
            authenticated: true,
            auth_scheme: 'session_cookie',
            reviewer_id: 'viewer-user',
            role: 'viewer',
            csrf_token: 'csrf-viewer-token',
          },
        };
      }
      if (url === '/api/v1/agents' && method === 'GET') {
        return { data: paginated(agents) };
      }
      return undefined;
    });

    renderApp({ route: '/login' });
    await signInAsAdmin(user);

    const mainNav = screen.getByRole('navigation', { name: 'Main navigation' });
    await user.click(within(mainNav).getByRole('link', { name: 'Agents' }));

    expect(await screen.findByText('readonly-agent')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Archive$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Unarchive$/i })).not.toBeInTheDocument();
  });
});
