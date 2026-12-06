import { useRef } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Activity,
  Bot,
  CheckSquare,
  FileText,
  LayoutDashboard,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import { cn } from '../../utils/cn';

const NAV_ITEMS = [
  { to: '/overview', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/agents', label: 'Agents', icon: Bot },
  { to: '/playground', label: 'Agent Playground', icon: Terminal },
  { to: '/tools', label: 'Tools', icon: Wrench },
  { to: '/policies', label: 'Policies', icon: ShieldCheck },
  { to: '/approvals', label: 'Approvals', icon: CheckSquare, showBadge: true },
  { to: '/security-events', label: 'Security Events', icon: ShieldAlert },
  { to: '/audit-logs', label: 'Audit Logs', icon: FileText },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function SidebarContent({ pendingCount, onNavigate, healthState }) {
  const statusIconColor =
    healthState === 'healthy'
      ? '[color:var(--status-allow-fg)]'
      : healthState === 'degraded'
        ? '[color:var(--status-warn-fg)]'
        : healthState === 'checking'
          ? 'text-ink-muted'
          : '[color:var(--status-danger-fg)]';

  const statusText =
    healthState === 'healthy'
      ? 'Gateway Operational'
      : healthState === 'degraded'
        ? 'Database Degraded'
        : healthState === 'checking'
          ? 'Checking Gateway'
          : 'Gateway Offline';

  return (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex h-14 items-center justify-between border-b border-hairline px-5">
          <BrandLogo />
          {onNavigate && (
            <button
              type="button"
              onClick={onNavigate}
              aria-label="Close navigation menu"
              className="flex h-9 w-9 items-center justify-center rounded-control text-ink-secondary transition-colors duration-150 hover:bg-hovertint hover:text-ink lg:hidden"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <nav className="space-y-1 px-3 py-4" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'group flex items-center justify-between rounded-control px-3 py-2 text-[13px] font-medium transition-colors duration-150 ease-ledger',
                    isActive
                      ? '[background-color:var(--accent-tint)] text-accent-text font-semibold'
                      : 'text-ink-secondary hover:bg-hovertint hover:text-ink'
                  )
                }
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {item.showBadge && pendingCount > 0 && (
                  <span className="inline-flex min-w-[1.375rem] items-center justify-center rounded-control border status-badge-warning px-1.5 py-0.5 text-xs font-semibold tabular-nums leading-none">
                    {pendingCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-hairline px-4 py-4">
        <div className="flex items-center gap-2 text-xs font-medium text-ink-secondary">
          <Activity className={cn('h-3.5 w-3.5 shrink-0', statusIconColor)} aria-hidden="true" />
          <span className="truncate">{statusText}</span>
        </div>
        <p className="mt-1.5 text-xs font-medium text-ink-secondary">
          Safe autonomy. Human control.
        </p>
      </div>
    </div>
  );
}

export function Sidebar({ mobileOpen, onCloseMobile, pendingCount = 0, healthState = 'healthy' }) {
  const mobileDrawerRef = useRef(null);

  useDialogA11y({
    open: mobileOpen,
    containerRef: mobileDrawerRef,
    onClose: onCloseMobile,
  });

  return (
    <>
      {/* Desktop persistent ledger rail */}
      <aside className="hidden w-[248px] shrink-0 border-r border-hairline bg-rail lg:block">
        <SidebarContent pendingCount={pendingCount} healthState={healthState} />
      </aside>

      {/* Mobile accessible slide-over navigation */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div className="fixed inset-0 bg-black/60" onClick={onCloseMobile} aria-hidden="true" />
          <aside
            ref={mobileDrawerRef}
            tabIndex={-1}
            className="relative z-10 w-[264px] max-w-[85vw] border-r border-strong bg-rail shadow-floating focus:outline-none"
          >
            <SidebarContent
              pendingCount={pendingCount}
              onNavigate={onCloseMobile}
              healthState={healthState}
            />
          </aside>
        </div>
      )}
    </>
  );
}
