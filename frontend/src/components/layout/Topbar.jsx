import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  ChevronRight,
  Clock,
  LogOut,
  Menu,
  Moon,
  Shield,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { Badge } from '../ui/Badge';
import { formatDateTime, formatRelativeTime } from '../../utils/formatters';
import { ROLE_LABELS, ROLES } from '../../utils/rbac';
import { cn } from '../../utils/cn';

export function Topbar({
  title,
  breadcrumbs = [],
  onOpenMobileMenu,
  healthQuery,
  readinessQuery,
  pendingApprovals = [],
  pendingCount = 0,
}) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const notifRef = useRef(null);
  const profileRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const isCheckingHealth = healthQuery?.isLoading || readinessQuery?.isLoading;
  const apiConnected = healthQuery?.isSuccess && healthQuery?.data?.status === 'ok';
  const dbReady = readinessQuery?.isSuccess && readinessQuery?.data?.database === 'connected';
  const connectionLabel = isCheckingHealth
    ? 'Checking Status'
    : !apiConnected
      ? 'API Offline'
      : dbReady
        ? `Connected${healthQuery?.data?.latencyMs != null ? ` (${healthQuery.data.latencyMs}ms)` : ''}`
        : 'DB Degraded';

  const statusPillClass = isCheckingHealth
    ? 'status-badge-neutral'
    : !apiConnected
      ? 'status-badge-danger'
      : dbReady
        ? 'status-badge-success'
        : 'status-badge-warning';

  const actorName = user?.reviewerId || 'admin';
  const roleLabel = ROLE_LABELS[user?.role] || user?.role || 'Administrator';
  const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-hairline bg-surface px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-hairline text-ink-secondary transition-colors duration-150 hover:bg-hovertint hover:text-ink lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="min-w-0">
          {breadcrumbs.length > 0 && (
            <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-xs text-ink-secondary sm:flex">
              {breadcrumbs.map((crumb, idx) => (
                <span key={crumb.label} className="flex items-center gap-1.5">
                  {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />}
                  {crumb.to ? (
                    <Link to={crumb.to} className="hover:text-ink hover:underline">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="truncate font-medium text-ink">{crumb.label}</span>
                  )}
                </span>
              ))}
            </nav>
          )}
          <span className="truncate text-sm font-semibold text-ink sm:hidden">
            {title}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-2.5">
        <Badge tone={isSuperAdmin ? 'info' : 'neutral'} className="hidden md:inline-flex">
          {roleLabel}
        </Badge>
        {/* Backend connection probe */}
        <Link
          to="/settings"
          title="View backend health and readiness"
          className={cn(
            'hidden items-center gap-1.5 rounded-control border px-2.5 py-1 text-xs font-medium sm:inline-flex',
            statusPillClass
          )}
        >
          {apiConnected || isCheckingHealth ? (
            <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span className="tabular-nums">{connectionLabel}</span>
        </Link>

        {/* Pending Approvals Popover */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => {
              setProfileOpen(false);
              setNotifOpen((prev) => !prev);
            }}
            aria-label={`Pending approvals (${pendingCount})`}
            aria-expanded={notifOpen}
            className="relative flex h-9 w-9 items-center justify-center rounded-control border border-hairline bg-inset text-ink-secondary transition-colors duration-150 hover:bg-hovertint hover:text-ink"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {pendingCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[1rem] items-center justify-center rounded-control px-1 text-xs font-bold tabular-nums leading-none [background-color:var(--status-warn-fg)] text-canvas ring-2 ring-[rgb(var(--bg-surface))]">
                {pendingCount > 99 ? '99+' : pendingCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="fixed inset-x-3 top-14 z-40 mt-1 rounded-panel border border-strong bg-surface shadow-floating sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80">
              <div className="flex items-center justify-between border-b border-hairline px-4 py-2.5">
                <span className="text-xs font-semibold text-ink">
                  Pending Approvals ({pendingCount})
                </span>
                <Link
                  to="/approvals"
                  onClick={() => setNotifOpen(false)}
                  className="text-xs font-medium text-accent-text hover:underline"
                >
                  Open queue
                </Link>
              </div>
              <div className="max-h-72 divide-y divide-[var(--border-subtle)] overflow-y-auto">
                {pendingApprovals.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-ink-secondary">
                    No pending human approvals.
                  </p>
                ) : (
                  pendingApprovals.map((item) => (
                    <Link
                      key={item.id}
                      to={`/approvals?highlight=${item.id}`}
                      onClick={() => setNotifOpen(false)}
                      className="block px-4 py-2.5 transition-colors duration-150 hover:bg-hovertint/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-xs font-medium text-ink">
                          {item.tool_name} · {item.action}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium [color:var(--status-warn-fg)]">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {formatRelativeTime(item.requested_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-xs text-ink-secondary">
                        {item.resource}
                      </p>
                    </Link>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Theme toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          className="flex h-9 w-9 items-center justify-center rounded-control border border-hairline bg-inset text-ink-secondary transition-colors duration-150 hover:bg-hovertint hover:text-ink"
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        {/* User Profile / Logout */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => {
              setNotifOpen(false);
              setProfileOpen((prev) => !prev);
            }}
            aria-label={`Account menu for ${actorName}`}
            aria-expanded={profileOpen}
            className="flex h-9 items-center gap-2 rounded-control border border-hairline bg-inset px-2.5 text-xs font-medium text-ink transition-colors duration-150 hover:bg-hovertint"
          >
            <Shield className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
            <span className="hidden max-w-[120px] truncate sm:inline">{actorName}</span>
          </button>

          {profileOpen && (
            <div className="fixed inset-x-3 top-14 z-40 mt-1 rounded-panel border border-strong bg-surface p-2 shadow-floating sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-64">
              <div className="border-b border-hairline px-2.5 py-2">
                <p className="truncate text-xs font-semibold text-ink">{actorName}</p>
                <p className="mt-1 text-xs text-ink-secondary">
                  Role: <span className="font-mono text-ink">{roleLabel}</span>
                </p>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  Scheme: <span className="font-mono">{user?.authScheme || 'session_cookie'}</span>
                </p>
                {user?.expiresAt && (
                  <p className="mt-0.5 text-xs text-ink-secondary tabular-nums">
                    Expires: <span className="font-mono">{formatDateTime(user.expiresAt)}</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  logout({ type: 'info', message: 'You have been signed out safely.' });
                }}
                className="mt-1 flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left text-xs font-medium [color:var(--status-danger-fg)] transition-colors duration-150 hover:bg-hovertint"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
