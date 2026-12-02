import { describe, expect, it } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockApiAdapter, paginated, renderApp, signInAsAdmin } from './testUtils';

describe('Public landing page and dashboard routing', () => {
  it('renders public landing page at / without calling auth session endpoints', async () => {
    const calls = installMockApiAdapter(({ url }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      return undefined;
    });

    renderApp({ route: '/' });

    expect(
      await screen.findByRole('heading', {
        name: /Give AI Agents the Freedom to Act\. Keep Humans in Control\./i,
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /An AI Agent Should Not Be Its Own Security Boundary\./i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /A Deterministic Boundary Between AI and Action\./i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Security That Lives Outside the Model\./i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Measured Against Adversarial and Legitimate Scenarios\./i })
    ).toBeInTheDocument();
    expect(screen.getByText('68 / 68')).toBeInTheDocument();
    expect(screen.getByText('68/68')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Explore the Architecture/i })).toHaveAttribute(
      'href',
      '#architecture'
    );
    const methodologyLinks = screen.getAllByRole('link', { name: /Benchmark methodology/i });
    expect(methodologyLinks.length).toBeGreaterThanOrEqual(2);
    expect(methodologyLinks[0]).toHaveAttribute(
      'href',
      'https://github.com/Ravikiran9988/axly-chaperone/blob/main/docs/benchmark-methodology.md'
    );
    expect(screen.getAllByText('34 / 34')).toHaveLength(2);
    expect(calls.some((c) => c.url === '/api/v1/auth/session')).toBe(false);
  });

  it('allows already-authenticated session to reach /overview directly', async () => {
    installMockApiAdapter(({ url }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      if (url === '/api/v1/auth/session') {
        return {
          status: 200,
          data: {
            authenticated: true,
            auth_scheme: 'session_cookie',
            reviewer_id: 'secops-lead',
            role: 'super_admin',
            csrf_token: 'csrf-cookie-123',
          },
        };
      }
      return { data: paginated([]) };
    });

    renderApp({ route: '/overview' });
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
  });

  it('supports interactive boundary preview and lifecycle stages on landing page', async () => {
    const user = userEvent.setup();
    installMockApiAdapter(() => undefined);

    renderApp({ route: '/' });

    const preview = await screen.findByLabelText(/Interactive governance boundary preview/i);
    expect(within(preview).getByText('documents/invoice.txt')).toBeInTheDocument();
    expect(within(preview).getByText('200 OK')).toBeInTheDocument();

    await user.click(within(preview).getByRole('tab', { name: /Injected Read/i }));
    expect(within(preview).getByText('private/secrets.txt')).toBeInTheDocument();
    expect(within(preview).getByText('403 Forbidden')).toBeInTheDocument();

    await user.click(within(preview).getByRole('tab', { name: /Finance Email/i }));
    expect(within(preview).getByText('REQUIRE_APPROVAL')).toBeInTheDocument();
    expect(within(preview).getByText('finance@company.com')).toBeInTheDocument();

    await user.click(within(preview).getByRole('tab', { name: /Read Invoice/i }));
    expect(within(preview).getByText('documents/invoice.txt')).toBeInTheDocument();

    const lifecycle = screen.getByRole('tablist', {
      name: /Six-stage Chaperone request lifecycle/i,
    });
    await user.click(within(lifecycle).getByRole('tab', { name: /5.*Verify/i }));
    expect(screen.getByRole('heading', { name: /5\. Verify/i })).toBeInTheDocument();
  });

  it('navigates from Open Dashboard to /login and reaches /overview after sign-in', async () => {
    const user = userEvent.setup();
    installMockApiAdapter(({ url }) => {
      if (url === '/health') return { data: { status: 'ok', service: 'AXLY Chaperone', version: '0.1.0' } };
      if (url === '/ready') return { data: { status: 'ready', service: 'AXLY Chaperone', database: 'connected' } };
      if (url.startsWith('/api/v1/auth/')) return undefined;
      return { data: paginated([]) };
    });

    renderApp({ route: '/' });

    const openLinks = await screen.findAllByRole('link', { name: /Open Dashboard/i });
    await user.click(openLinks[0]);

    expect(
      await screen.findByRole('heading', { name: /Administrator Sign In/i })
    ).toBeInTheDocument();

    await signInAsAdmin(user);
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
  });

  it('defaults to light mode on /, persists toggle via axly-landing-theme, and leaves dashboard light mode untouched', async () => {
    const user = userEvent.setup();
    window.localStorage.removeItem('axly-landing-theme');
    window.localStorage.removeItem('axly_chaperone_theme');
    installMockApiAdapter(() => undefined);

    renderApp({ route: '/' });

    const landingRoot = document.querySelector('.landing-root');
    expect(landingRoot).toHaveAttribute('data-landing-theme', 'light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    await user.click(screen.getAllByRole('button', { name: 'Dark mode' })[0]);
    expect(landingRoot).toHaveAttribute('data-landing-theme', 'dark');
    expect(window.localStorage.getItem('axly-landing-theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem('axly_chaperone_theme')).not.toBe('dark');

    // Persists across reload/remount
    cleanup();
    renderApp({ route: '/' });
    expect(document.querySelector('.landing-root')).toHaveAttribute('data-landing-theme', 'dark');

    // Toggle inside mobile drawer also switches back cleanly
    await user.click(screen.getByRole('button', { name: /Open navigation menu/i }));
    const mobileDialog = screen.getByRole('dialog', { name: /Mobile menu/i });
    await user.click(within(mobileDialog).getByRole('button', { name: /Light Mode/i }));
    expect(document.querySelector('.landing-root')).toHaveAttribute('data-landing-theme', 'light');
    expect(window.localStorage.getItem('axly-landing-theme')).toBe('light');

    // Invalid stored value falls back cleanly to Light Mode
    cleanup();
    window.localStorage.setItem('axly-landing-theme', 'unexpected-value');
    renderApp({ route: '/' });
    expect(document.querySelector('.landing-root')).toHaveAttribute('data-landing-theme', 'light');
  });
});
