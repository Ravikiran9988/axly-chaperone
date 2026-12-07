import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockApiAdapter, paginated, renderApp, signInAsAdmin } from './testUtils';

describe('Authentication, cookie sessions, CSRF, and error handling', () => {
  it('authenticates via session cookie, attaches CSRF on state changes, never sends X-Admin-Actor, and signs out', async () => {
    const user = userEvent.setup();
    let loggedIn = false;

    const calls = installMockApiAdapter(({ method, url, body }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      if (url === '/api/v1/auth/session') {
        return loggedIn
          ? {
              data: {
                authenticated: true,
                auth_scheme: 'session_cookie',
                reviewer_id: 'secops-lead',
                role: 'super_admin',
                csrf_token: 'csrf-abc-123',
              },
            }
          : { status: 401, data: { error: { code: 'ADMIN_AUTH_REQUIRED', message: 'Auth required' } } };
      }
      if (url === '/api/v1/auth/login' && method === 'POST') {
        if (body?.username === 'secops-lead' && body?.password === 'ValidAdminPassword!123') {
          loggedIn = true;
          return {
            data: {
              authenticated: true,
              auth_scheme: 'session_cookie',
              reviewer_id: 'secops-lead',
              role: 'super_admin',
              csrf_token: 'csrf-abc-123',
            },
          };
        }
        return {
          status: 401,
          data: { error: { code: 'INVALID_ADMIN_CREDENTIALS', message: 'Invalid administrator username or password.' } },
        };
      }
      if (url === '/api/v1/auth/logout' && method === 'POST') {
        loggedIn = false;
        return { data: { logged_out: true } };
      }
      if (url.startsWith('/api/v1/')) return { data: paginated([]) };
      return { status: 404, data: {} };
    });

    renderApp({ route: '/login' });

    await user.type(await screen.findByLabelText(/Administrator Username/i), 'secops-lead');
    await user.type(screen.getByLabelText(/^Password$/i), 'wrong-password');
    await user.click(screen.getByRole('button', { name: /Sign In with Session Cookie/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Invalid administrator username or password/i);

    await user.clear(screen.getByLabelText(/^Password$/i));
    await user.type(screen.getByLabelText(/^Password$/i), 'ValidAdminPassword!123');
    await user.click(screen.getByRole('button', { name: /Sign In with Session Cookie/i }));

    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
    const persistedStorage = JSON.stringify(window.localStorage);
    expect(persistedStorage).not.toContain('ValidAdminPassword');
    expect(persistedStorage).not.toContain('csrf-abc-123');
    expect(persistedStorage).not.toContain('secops-lead');
    expect(calls.every((c) => !c.headers['X-Admin-Actor'] && !c.headers['X-Admin-Key'])).toBe(true);

    // Sign out must send X-CSRF-Token automatically
    await user.click(screen.getByRole('button', { name: /secops-lead/i }));
    await user.click(screen.getByRole('button', { name: /Sign Out/i }));

    expect(await screen.findByRole('heading', { name: /Administrator Sign In/i })).toBeInTheDocument();
    const logoutCall = calls.find((c) => c.url === '/api/v1/auth/logout');
    expect(logoutCall?.headers['X-CSRF-Token']).toBe('csrf-abc-123');
  });

  it('rejects agent API keys entered into bootstrap admin key login immediately', async () => {
    const user = userEvent.setup();
    const calls = installMockApiAdapter(({ url }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      return undefined;
    });

    renderApp({ route: '/login' });
    await user.click(screen.getByRole('tab', { name: /Bootstrap Key/i }));
    await user.type(await screen.findByLabelText(/Bootstrap Admin Key/i), 'axly_ag_12345678_secret');
    await user.click(screen.getByRole('button', { name: /Authenticate Session/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Agent API keys/i);
    expect(calls.some((c) => c.url === '/api/v1/auth/login')).toBe(false);
  });

  it('handles expired/rejected sessions (401) from protected API responses', async () => {
    const user = userEvent.setup();
    let rejectRequests = false;

    installMockApiAdapter(({ url }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      if (url === '/api/v1/agents') {
        if (rejectRequests) {
          return {
            status: 401,
            data: { error: { code: 'SESSION_EXPIRED', message: 'Administrative session has expired.' } },
          };
        }
        return { data: paginated([]) };
      }
      return undefined;
    });

    renderApp({ route: '/login' });
    await signInAsAdmin(user);

    rejectRequests = true;
    await user.click(screen.getByRole('link', { name: 'Agents' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Administrator Sign In/i })).toBeInTheDocument();
    });
    expect(screen.getByRole('status')).toHaveTextContent(/session expired or was revoked/i);
  });

  it('displays structured API error states with retry when backend fails with 500', async () => {
    const user = userEvent.setup();
    let failAgents = true;

    installMockApiAdapter(({ url }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      if (url === '/api/v1/agents') {
        if (failAgents) {
          return {
            status: 500,
            data: { error: { code: 'INTERNAL_ERROR', message: 'Database query failed', correlation_id: 'cid-err-99' } },
          };
        }
        return { data: paginated([]) };
      }
      return undefined;
    });

    renderApp({ route: '/login' });
    failAgents = false;
    await signInAsAdmin(user);

    failAgents = true;
    await user.click(screen.getByRole('link', { name: 'Agents' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Database query failed/i);
    expect(screen.getByRole('alert')).toHaveTextContent(/cid-err-99/i);

    failAgents = false;
    await user.click(screen.getByRole('button', { name: /Retry/i }));
    expect(await screen.findByText(/No agents registered yet/i)).toBeInTheDocument();
  });
});

describe('Login page gateway connectivity and readiness fallback', () => {
  it('shows primary /health gateway status and separate DB readiness when health succeeds', async () => {
    installMockApiAdapter(({ url }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      return undefined;
    });

    renderApp({ route: '/login' });

    const gatewayText = await screen.findByText('Gateway v0.1.0 online');
    const dbText = await screen.findByText('DB Ready');
    expect(gatewayText).toBeInTheDocument();
    expect(dbText).toBeInTheDocument();
    expect(screen.getByTestId('login-gateway-status')).not.toBe(screen.getByTestId('login-db-status'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('keeps /health as primary gateway indicator when /health succeeds and /ready returns 503', async () => {
    installMockApiAdapter(({ url }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') {
        return {
          status: 503,
          data: { status: 'not_ready', service: 'AXLY Chaperone', database: 'unavailable' },
        };
      }
      return undefined;
    });

    renderApp({ route: '/login' });

    expect(await screen.findByText('Gateway v0.1.0 online')).toBeInTheDocument();
    expect(await screen.findByText('DB Unavailable')).toBeInTheDocument();
    expect(screen.queryByText(/Gateway unreachable/i)).not.toBeInTheDocument();
  });

  it('uses /ready HTTP 200 as fallback when /health is blocked and ignores 401 session probe', async () => {
    const calls = installMockApiAdapter(({ url }) => {
      if (url === '/health') {
        const blocked = new Error('net::ERR_BLOCKED_BY_CLIENT');
        blocked.code = 'ERR_BLOCKED_BY_CLIENT';
        throw blocked;
      }
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      return undefined;
    });

    renderApp({ route: '/login' });

    expect(await screen.findByText('Gateway online')).toBeInTheDocument();
    expect(await screen.findByText('DB Ready')).toBeInTheDocument();
    expect(screen.getByTestId('login-gateway-status')).not.toHaveTextContent(/undefined/i);
    expect(screen.getByTestId('login-gateway-status')).not.toBe(screen.getByTestId('login-db-status'));
    expect(screen.queryByText(/Gateway unreachable/i)).not.toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/v1/auth/session')).toBe(true);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows gateway reachable and DB unavailable separately when /health is blocked and /ready returns 503', async () => {
    installMockApiAdapter(({ url }) => {
      if (url === '/health') {
        const blocked = new Error('net::ERR_BLOCKED_BY_CLIENT');
        blocked.code = 'ERR_BLOCKED_BY_CLIENT';
        throw blocked;
      }
      if (url === '/ready') {
        return {
          status: 503,
          data: { status: 'not_ready', service: 'AXLY Chaperone', database: 'unavailable' },
        };
      }
      return undefined;
    });

    renderApp({ route: '/login' });

    expect(await screen.findByText('Gateway online')).toBeInTheDocument();
    expect(await screen.findByText('DB Unavailable')).toBeInTheDocument();
    expect(screen.getByTestId('login-gateway-status')).not.toBe(screen.getByTestId('login-db-status'));
    expect(screen.queryByText(/Gateway unreachable/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows gateway unreachable when both /health and /ready fail', async () => {
    installMockApiAdapter(({ url }) => {
      if (url === '/health') {
        const blocked = new Error('net::ERR_BLOCKED_BY_CLIENT');
        blocked.code = 'ERR_BLOCKED_BY_CLIENT';
        throw blocked;
      }
      if (url === '/ready') {
        throw new Error('Network Error');
      }
      return undefined;
    });

    renderApp({ route: '/login' });

    expect(await screen.findByText('Gateway unreachable')).toBeInTheDocument();
    expect(screen.queryByTestId('login-db-status')).not.toBeInTheDocument();
    expect(screen.queryByText(/DB Ready/i)).not.toBeInTheDocument();
  });
});
