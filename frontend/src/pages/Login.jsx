import { useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  UserCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useLoginGatewayWakeup } from '../hooks/useHealth';
import { loginBootstrapSchema, loginCredentialsSchema } from '../utils/validators';
import { BrandLogo } from '../components/layout/BrandLogo';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { getDefaultRouteForRole, ROLES } from '../utils/rbac';

const SUPER_ADMIN_ONLY_PATHS = new Set([
  '/overview',
  '/admin/users',
  '/security-settings',
  '/evaluation',
]);

function formatCountdownClock(totalSeconds) {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = String(Math.floor(clamped / 60)).padStart(2, '0');
  const secs = String(clamped % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function Login() {
  const { login, isAuthenticated, user, sessionNotice, clearNotice } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const requestedFrom = location.state?.from?.pathname;
  const fromPath = requestedFrom && requestedFrom !== '/' ? requestedFrom : '/overview';

  const {
    healthQuery,
    readinessQuery,
    healthOk,
    readinessData,
    apiConnected,
    dbReady,
    isProbing,
    isWaking,
    timedOut,
    remainingSeconds,
    retryConnection,
  } = useLoginGatewayWakeup();

  const [loginTab, setLoginTab] = useState('credentials'); // 'credentials' | 'bootstrap'
  const [showSecret, setShowSecret] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const credentialsTabRef = useRef(null);
  const bootstrapTabRef = useRef(null);
  const idPrefix = useId();
  const credentialsTabId = `${idPrefix}-tab-credentials`;
  const bootstrapTabId = `${idPrefix}-tab-bootstrap`;
  const credentialsPanelId = `${idPrefix}-panel-credentials`;
  const bootstrapPanelId = `${idPrefix}-panel-bootstrap`;

  const credentialsForm = useForm({
    resolver: zodResolver(loginCredentialsSchema),
    defaultValues: { username: '', password: '' },
  });

  const bootstrapForm = useForm({
    resolver: zodResolver(loginBootstrapSchema),
    defaultValues: { adminKey: '' },
  });

  const remainingUnit = remainingSeconds === 1 ? 'second' : 'seconds';
  const isCheckingDb = apiConnected && readinessQuery.isFetching && !readinessData;

  const switchTab = (nextTab) => {
    setLoginTab(nextTab);
    setAuthError(null);
    setShowSecret(false);
  };

  const handleTabKeyDown = (event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      let nextTab = loginTab;
      if (event.key === 'Home') nextTab = 'credentials';
      else if (event.key === 'End') nextTab = 'bootstrap';
      else nextTab = loginTab === 'credentials' ? 'bootstrap' : 'credentials';
      switchTab(nextTab);
      if (nextTab === 'credentials') credentialsTabRef.current?.focus();
      else bootstrapTabRef.current?.focus();
    }
  };

  const onSubmitCredentials = async (values) => {
    setAuthError(null);
    clearNotice();
    setSubmitting(true);
    try {
      const sessionInfo = await login({ username: values.username, password: values.password });
      const roleHome = getDefaultRouteForRole(sessionInfo?.role);
      const blockedForNormalAdmin =
        sessionInfo?.role === ROLES.NORMAL_ADMIN && SUPER_ADMIN_ONLY_PATHS.has(fromPath);
      const targetPath = blockedForNormalAdmin
        ? roleHome
        : requestedFrom && requestedFrom !== '/'
          ? requestedFrom
          : roleHome;
      navigate(targetPath, { replace: true });
    } catch (err) {
      setAuthError(err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const onSubmitBootstrap = async (values) => {
    setAuthError(null);
    clearNotice();
    if (values.adminKey?.trim().startsWith('axly_ag_')) {
      setAuthError(
        'Agent API keys (axly_ag_...) cannot be used to access the administrative control plane.'
      );
      return;
    }
    setSubmitting(true);
    try {
      const sessionInfo = await login({ adminKey: values.adminKey });
      const roleHome = getDefaultRouteForRole(sessionInfo?.role);
      navigate(requestedFrom && requestedFrom !== '/' ? requestedFrom : roleHome, {
        replace: true,
      });
    } catch (err) {
      setAuthError(err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-canvas px-4 py-8 text-ink">
      <header className="mx-auto flex w-full max-w-md items-center justify-between gap-4">
        <Link to="/" aria-label="Return to AXLY Chaperone landing page">
          <BrandLogo />
        </Link>
        <div className="flex items-center gap-2">
          <Link
            to="/"
            className="inline-flex h-9 items-center rounded-control border border-hairline bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors duration-150 ease-ledger hover:bg-hovertint hover:text-ink"
          >
            Home
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            className="flex h-9 w-9 items-center justify-center rounded-control border border-strong bg-surface text-ink-secondary transition-colors duration-150 ease-ledger hover:bg-hovertint hover:text-ink"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <main id="main-content" className="mx-auto my-6 w-full max-w-md">
        <div className="rounded-panel border border-strong bg-surface p-6 shadow-floating sm:p-8">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-ink">
                Administrator Sign In
              </h1>
              <p className="mt-1.5 text-xs text-ink-secondary">
                Authenticate for a short-lived HttpOnly governance session.
              </p>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-hairline bg-inset text-ink-secondary">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>

          <div className="mt-4 space-y-2.5 rounded-control border border-hairline bg-inset px-3 py-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                data-testid="login-gateway-status"
                className="flex min-w-0 items-center gap-2 text-ink-secondary"
              >
                {isWaking ? (
                  <Loader2
                    className="h-3.5 w-3.5 shrink-0 animate-spin text-accent-text"
                    aria-hidden="true"
                  />
                ) : apiConnected ? (
                  <Wifi
                    className="h-3.5 w-3.5 shrink-0 [color:var(--status-allow-fg)]"
                    aria-hidden="true"
                  />
                ) : (
                  <WifiOff
                    className="h-3.5 w-3.5 shrink-0 [color:var(--status-danger-fg)]"
                    aria-hidden="true"
                  />
                )}
                {isWaking ? (
                  <span className="font-medium text-ink">
                    {`Waking up gateway \u2014 ${remainingSeconds} ${remainingUnit} left`}
                  </span>
                ) : apiConnected ? (
                  <span className="flex items-center gap-1.5 font-medium text-ink">
                    <span>Gateway Online</span>
                    {healthOk && healthQuery.data?.version && (
                      <span className="font-mono text-ink-secondary">
                        {`v${healthQuery.data.version}`}
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="font-medium [color:var(--status-danger-fg)]">
                    Gateway is taking longer than expected. Please retry.
                  </span>
                )}
              </span>

              {isWaking ? (
                <span
                  data-testid="login-wakeup-timer"
                  className="font-mono font-semibold tabular-nums text-ink"
                >
                  {formatCountdownClock(remainingSeconds)}
                </span>
              ) : (
                apiConnected && (
                  <span
                    data-testid="login-db-status"
                    className={
                      isCheckingDb
                        ? 'flex items-center gap-1.5 font-medium text-ink-secondary'
                        : dbReady
                          ? 'font-medium [color:var(--status-allow-fg)]'
                          : 'font-medium [color:var(--status-warn-fg)]'
                    }
                  >
                    {isCheckingDb && (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    )}
                    {isCheckingDb
                      ? 'Checking Database...'
                      : dbReady
                        ? 'Database Ready'
                        : 'Database Unavailable'}
                  </span>
                )
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2">
              <span className="text-ink-secondary">
                {isWaking
                  ? isProbing
                    ? 'Connecting to Render backend...'
                    : 'Waiting to retry every 5s...'
                  : timedOut
                    ? 'Backend did not respond within 45 seconds.'
                    : isCheckingDb
                      ? 'Checking database readiness...'
                      : dbReady
                        ? 'API and database probes healthy.'
                        : 'API reachable; database probe unavailable.'}
              </span>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={retryConnection}
                disabled={isProbing}
                aria-label="Wake up / Retry connection"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isProbing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Wake up / Retry connection
              </Button>
            </div>
          </div>

          {/* Auth method tabs */}
          <div
            role="tablist"
            aria-label="Authentication method"
            className="mt-4 grid grid-cols-2 gap-1 rounded-control border border-hairline bg-rail p-1 text-xs"
          >
            <button
              ref={credentialsTabRef}
              id={credentialsTabId}
              type="button"
              role="tab"
              aria-selected={loginTab === 'credentials'}
              aria-controls={credentialsPanelId}
              tabIndex={loginTab === 'credentials' ? 0 : -1}
              onClick={() => switchTab('credentials')}
              onKeyDown={handleTabKeyDown}
              className={`flex min-h-[32px] items-center justify-center gap-1.5 rounded-control px-2.5 py-1.5 font-medium transition-colors duration-150 ease-ledger ${
                loginTab === 'credentials'
                  ? 'border border-hairline bg-surface text-ink font-semibold'
                  : 'border border-transparent text-ink-secondary hover:text-ink'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Admin Account
            </button>
            <button
              ref={bootstrapTabRef}
              id={bootstrapTabId}
              type="button"
              role="tab"
              aria-selected={loginTab === 'bootstrap'}
              aria-controls={bootstrapPanelId}
              tabIndex={loginTab === 'bootstrap' ? 0 : -1}
              onClick={() => switchTab('bootstrap')}
              onKeyDown={handleTabKeyDown}
              className={`flex min-h-[32px] items-center justify-center gap-1.5 rounded-control px-2.5 py-1.5 font-medium transition-colors duration-150 ease-ledger ${
                loginTab === 'bootstrap'
                  ? 'border border-hairline bg-surface text-ink font-semibold'
                  : 'border border-transparent text-ink-secondary hover:text-ink'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Bootstrap Key
            </button>
          </div>

          {isAuthenticated && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-control border p-3 text-xs status-badge-success">
              <span>
                Signed in as <strong className="font-mono">{user?.reviewerId || 'admin'}</strong>.
              </span>
              <Link to="/overview" className="font-semibold underline">
                Open Overview
              </Link>
            </div>
          )}

          {sessionNotice && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2.5 rounded-control border p-3 text-xs status-badge-warning"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{sessionNotice.message}</p>
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-control border p-3 text-xs status-badge-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{authError}</p>
            </div>
          )}

          {loginTab === 'credentials' ? (
            <div
              id={credentialsPanelId}
              role="tabpanel"
              aria-labelledby={credentialsTabId}
            >
              <form
                onSubmit={credentialsForm.handleSubmit(onSubmitCredentials)}
                className="mt-4 space-y-4"
                noValidate
              >
                <Input
                  label="Administrator Username"
                  type="text"
                  autoComplete="username"
                  placeholder="e.g. secops-lead"
                  error={credentialsForm.formState.errors.username?.message}
                  {...credentialsForm.register('username')}
                />

                <div className="relative">
                  <Input
                    label="Password"
                    type={showSecret ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter account password"
                    error={credentialsForm.formState.errors.password?.message}
                    className="pr-10"
                    {...credentialsForm.register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((prev) => !prev)}
                    aria-label={showSecret ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-[27px] flex h-8 w-8 items-center justify-center rounded-control text-ink-secondary transition-colors duration-150 hover:bg-hovertint hover:text-ink"
                  >
                    {showSecret ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                <Button type="submit" className="w-full" isLoading={submitting}>
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Sign In with Session Cookie
                </Button>
              </form>
            </div>
          ) : (
            <div
              id={bootstrapPanelId}
              role="tabpanel"
              aria-labelledby={bootstrapTabId}
            >
              <form
                onSubmit={bootstrapForm.handleSubmit(onSubmitBootstrap)}
                className="mt-4 space-y-4"
                noValidate
              >
                <div className="relative">
                  <Input
                    label="Bootstrap Admin Key"
                    type={showSecret ? 'text' : 'password'}
                    mono
                    autoComplete="current-password"
                    placeholder="axly_adm_..."
                    hint="Exchanges the single-admin dev/demo key once for a short-lived HttpOnly cookie session."
                    error={bootstrapForm.formState.errors.adminKey?.message}
                    className="pr-10"
                    {...bootstrapForm.register('adminKey')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((prev) => !prev)}
                    aria-label={showSecret ? 'Hide bootstrap key' : 'Show bootstrap key'}
                    className="absolute right-1.5 top-[27px] flex h-8 w-8 items-center justify-center rounded-control text-ink-secondary transition-colors duration-150 hover:bg-hovertint hover:text-ink"
                  >
                    {showSecret ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                <Button type="submit" className="w-full" isLoading={submitting}>
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Authenticate Session
                </Button>
              </form>
            </div>
          )}

          <div className="mt-5 border-t border-hairline pt-4 text-xs leading-relaxed text-ink-secondary">
            Authentication issues a server-managed <code>HttpOnly</code>, <code>SameSite</code>{' '}
            session cookie protected by <code>X-CSRF-Token</code>. Reviewer identity is derived
            strictly server-side — never stored in <code>localStorage</code>.
          </div>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-md text-center text-xs font-medium text-ink-secondary">
        AXLY Chaperone · Safe autonomy. Human control.
      </footer>
    </div>
  );
}
