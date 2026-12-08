import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockApiAdapter, paginated, renderApp, signInAsAdmin } from './testUtils';
import { HEALTH_PROBE_TIMEOUT_MS } from '../services/health';
import { API_TIMEOUT_MS } from '../services/api';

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

describe('Login page gateway wake-up, readiness, and retry experience', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const advanceFakeTime = async (ms) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  };

  it('shows Gateway Online and Database Ready and stops polling once connected', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const calls = installMockApiAdapter(({ url }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      return undefined;
    });

    renderApp({ route: '/login' });

    await advanceFakeTime(50);

    expect(screen.getByTestId('login-gateway-status')).toHaveTextContent('Gateway Online');
    expect(screen.getByTestId('login-gateway-status')).toHaveTextContent('v0.1.0');
    expect(screen.getByTestId('login-db-status')).toHaveTextContent('Database Ready');
    expect(screen.getByTestId('login-gateway-status')).not.toBe(screen.getByTestId('login-db-status'));
    expect(screen.getByRole('button', { name: /Wake up \/ Retry connection/i })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    const healthCallsAfterConnect = calls.filter((c) => c.url === '/health').length;
    const readyCallsAfterConnect = calls.filter((c) => c.url === '/ready').length;
    expect(healthCallsAfterConnect).toBe(1);
    expect(readyCallsAfterConnect).toBe(1);

    // Must not continuously poll after connection is established
    await advanceFakeTime(65000);
    expect(calls.filter((c) => c.url === '/health').length).toBe(1);
    expect(calls.filter((c) => c.url === '/ready').length).toBe(1);
  });

  it('uses /ready HTTP 200 fallback when /health is blocked and treats /api/v1/auth/session 401 as normal', async () => {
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

    expect(await screen.findByText('Gateway Online')).toBeInTheDocument();
    expect(await screen.findByText('Database Ready')).toBeInTheDocument();
    expect(screen.getByTestId('login-gateway-status')).not.toHaveTextContent(/undefined/i);
    expect(calls.some((c) => c.url === '/api/v1/auth/session')).toBe(true);
    expect(calls.every((c) => !c.url.includes('onrender.com'))).toBe(true);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows Gateway Online and Database Unavailable separately when API responds with /ready 503', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const calls = installMockApiAdapter(({ url }) => {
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
    await advanceFakeTime(50);

    expect(screen.getByTestId('login-gateway-status')).toHaveTextContent('Gateway Online');
    expect(screen.getByTestId('login-db-status')).toHaveTextContent('Database Unavailable');
    expect(screen.getByTestId('login-gateway-status')).not.toBe(screen.getByTestId('login-db-status'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // API already responded; stop background wake-up polling
    const readyCount = calls.filter((c) => c.url === '/ready').length;
    await advanceFakeTime(30000);
    expect(calls.filter((c) => c.url === '/ready').length).toBe(readyCount);
  });

  it('retries every 5s with elapsed timer while sleeping and stops polling immediately upon wake-up', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    let awake = false;

    const calls = installMockApiAdapter(({ url }) => {
      if (url === '/health' || url === '/ready') {
        if (!awake) {
          return { status: 502, data: { detail: 'Service starting' } };
        }
        return url === '/health'
          ? { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } }
          : { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      }
      return undefined;
    });

    renderApp({ route: '/login' });
    await advanceFakeTime(50);

    // Initial check failed -> shows waking state, countdown timer from 45s, and spinner
    expect(screen.getByTestId('login-gateway-status')).toHaveTextContent(/Waking up gateway — 45 seconds left/i);
    expect(screen.getByTestId('login-wakeup-timer')).toHaveTextContent('00:45');
    expect(calls.filter((c) => c.url === '/health').length).toBe(1);
    expect(calls.filter((c) => c.url === '/ready').length).toBe(1);

    // Advance 4 seconds: timer counts backward (45 -> 41), no retry yet
    await advanceFakeTime(4000);
    expect(screen.getByTestId('login-gateway-status')).toHaveTextContent(/Waking up gateway — 41 seconds left/i);
    expect(screen.getByTestId('login-wakeup-timer')).toHaveTextContent('00:41');
    expect(calls.filter((c) => c.url === '/health').length).toBe(1);

    // Advance 1 more second (total 5s): countdown decreases to 40s, automatic 5s retry runs
    await advanceFakeTime(1000);
    expect(screen.getByTestId('login-gateway-status')).toHaveTextContent(/Waking up gateway — 40 seconds left/i);
    expect(screen.getByTestId('login-wakeup-timer')).toHaveTextContent('00:40');
    expect(calls.filter((c) => c.url === '/health').length).toBe(2);
    expect(calls.filter((c) => c.url === '/ready').length).toBe(2);

    // Backend wakes up before the next 5s retry
    awake = true;
    await advanceFakeTime(5000);

    expect(screen.getByTestId('login-gateway-status')).toHaveTextContent('Gateway Online');
    expect(screen.getByTestId('login-db-status')).toHaveTextContent('Database Ready');
    expect(screen.queryByTestId('login-wakeup-timer')).not.toBeInTheDocument();

    const finalHealthCount = calls.filter((c) => c.url === '/health').length;
    expect(finalHealthCount).toBe(3);

    // Confirm zero continuous polling after wake-up succeeds
    await advanceFakeTime(60000);
    expect(calls.filter((c) => c.url === '/health').length).toBe(finalHealthCount);
  });

  it('uses an extended cold-start timeout (>15s) so slow waking probes complete cleanly', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    expect(HEALTH_PROBE_TIMEOUT_MS).toBeGreaterThan(API_TIMEOUT_MS);

    const observedTimeouts = {};
    const calls = installMockApiAdapter(
      ({ url, config }) =>
        new Promise((resolve) => {
          if (url === '/health') {
            observedTimeouts.health = config?.timeout;
            setTimeout(() => resolve({ data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } }), 24000);
            return;
          }
          if (url === '/ready') {
            observedTimeouts.ready = config?.timeout;
            setTimeout(() => resolve({ data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } }), 24000);
            return;
          }
          resolve({ status: 401, data: { error: { code: 'ADMIN_AUTH_REQUIRED', message: 'Auth required' } } });
        })
    );

    renderApp({ route: '/login' });
    await advanceFakeTime(20000);

    expect(observedTimeouts.health).toBe(HEALTH_PROBE_TIMEOUT_MS);
    expect(observedTimeouts.ready).toBe(HEALTH_PROBE_TIMEOUT_MS);

    // Still waking at 20s (past standard 15s API timeout), countdown at 25s (00:25)
    expect(screen.getByTestId('login-gateway-status')).toHaveTextContent(/Waking up gateway — 25 seconds left/i);
    expect(screen.getByTestId('login-wakeup-timer')).toHaveTextContent('00:25');

    // Completes at 24s on the original request
    await advanceFakeTime(4050);
    expect(screen.getByTestId('login-gateway-status')).toHaveTextContent('Gateway Online');
    expect(screen.getByTestId('login-db-status')).toHaveTextContent('Database Ready');
    expect(calls.filter((c) => c.url === '/health').length).toBe(1);
  });

  it('stops polling after 45 seconds and shows timeout message until manual retry', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    let awake = false;

    const calls = installMockApiAdapter(({ url }) => {
      if (url === '/health' || url === '/ready') {
        if (!awake) {
          throw new Error('Network Error');
        }
        return url === '/health'
          ? { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } }
          : { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      }
      return undefined;
    });

    renderApp({ route: '/login' });
    await advanceFakeTime(45000);

    expect(screen.getByTestId('login-gateway-status')).toHaveTextContent(
      'Gateway is taking longer than expected. Please retry.'
    );
    expect(screen.queryByTestId('login-db-status')).not.toBeInTheDocument();

    const callsAtTimeout = calls.filter((c) => c.url === '/health').length;
    expect(callsAtTimeout).toBe(9); // 0s, 5s, ..., 40s

    // Polling must remain stopped past 45s
    await advanceFakeTime(30000);
    expect(calls.filter((c) => c.url === '/health').length).toBe(callsAtTimeout);

    // Backend is now awake; manual retry restarts immediately and connects
    awake = true;
    const retryBtn = screen.getByRole('button', { name: /Wake up \/ Retry connection/i });
    expect(retryBtn).toBeEnabled();
    await act(async () => {
      fireEvent.click(retryBtn);
      await vi.advanceTimersByTimeAsync(50);
    });

    expect(screen.getByTestId('login-gateway-status')).toHaveTextContent('Gateway Online');
    expect(screen.getByTestId('login-db-status')).toHaveTextContent('Database Ready');
    expect(calls.filter((c) => c.url === '/health').length).toBe(callsAtTimeout + 1);
  });

  it('prevents duplicate requests on rapid repeated clicks of the retry button', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    let resolveHealth;
    let resolveReady;
    let hangNext = false;

    const calls = installMockApiAdapter(({ url }) => {
      if (url === '/health' || url === '/ready') {
        if (!hangNext) {
          throw new Error('Network Error');
        }
        return new Promise((resolve) => {
          if (url === '/health') resolveHealth = resolve;
          else resolveReady = resolve;
        });
      }
      return undefined;
    });

    renderApp({ route: '/login' });
    await advanceFakeTime(50);

    // During 5s wait (not in flight), retry button is enabled; switch next probe to hang
    hangNext = true;
    const retryBtn = screen.getByRole('button', { name: /Wake up \/ Retry connection/i });
    const countBeforeClick = calls.filter((c) => c.url === '/health').length;

    // Rapid repeated clicks must trigger only a single pair of requests
    await act(async () => {
      fireEvent.click(retryBtn);
      fireEvent.click(retryBtn);
      fireEvent.click(retryBtn);
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(retryBtn).toBeDisabled();
    expect(calls.filter((c) => c.url === '/health').length).toBe(countBeforeClick + 1);
    expect(calls.filter((c) => c.url === '/ready').length).toBe(countBeforeClick + 1);

    await act(async () => {
      resolveHealth({ data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } });
      resolveReady({ data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } });
      await vi.advanceTimersByTimeAsync(50);
    });

    expect(screen.getByTestId('login-gateway-status')).toHaveTextContent('Gateway Online');
  });

  it('stops polling and cleans up timers when the login page unmounts', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const calls = installMockApiAdapter(({ url }) => {
      if (url === '/health' || url === '/ready') {
        throw new Error('Network Error');
      }
      return undefined;
    });

    const { unmount } = renderApp({ route: '/login' });
    await advanceFakeTime(50);

    expect(screen.getByTestId('login-gateway-status')).toHaveTextContent(/Waking up gateway/i);
    const countAtUnmount = calls.filter((c) => c.url === '/health').length;

    unmount();

    await advanceFakeTime(30000);
    expect(calls.filter((c) => c.url === '/health').length).toBe(countAtUnmount);
    expect(calls.filter((c) => c.url === '/ready').length).toBe(countAtUnmount);
  });
});
