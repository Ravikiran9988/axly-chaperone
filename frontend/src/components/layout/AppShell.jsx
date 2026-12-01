import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { useHealthQuery, useReadinessQuery } from '../../hooks/useHealth';
import { usePendingApprovalsCount } from '../../hooks/useApprovals';

export function AppShell({ title, breadcrumbs = [], children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const healthQuery = useHealthQuery();
  const readinessQuery = useReadinessQuery();
  const pendingSummary = usePendingApprovalsCount(true);

  const isChecking = healthQuery.isLoading || readinessQuery.isLoading;
  const apiConnected = healthQuery.isSuccess && healthQuery.data?.status === 'ok';
  const dbReady = readinessQuery.isSuccess && readinessQuery.data?.database === 'connected';
  const healthState = isChecking
    ? 'checking'
    : !apiConnected
      ? 'offline'
      : dbReady
        ? 'healthy'
        : 'degraded';

  const pendingCount = pendingSummary.data?.total ?? 0;
  const pendingApprovals = pendingSummary.data?.items ?? [];

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-control focus:bg-accent focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-accent-ink focus:shadow-floating"
      >
        Skip to main content
      </a>

      <Sidebar
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        pendingCount={pendingCount}
        healthState={healthState}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          title={title}
          breadcrumbs={breadcrumbs}
          onOpenMobileMenu={() => setMobileOpen(true)}
          healthQuery={healthQuery}
          readinessQuery={readinessQuery}
          pendingApprovals={pendingApprovals}
          pendingCount={pendingCount}
        />
        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 p-4 focus:outline-none sm:p-6">
          <div className="mx-auto max-w-7xl space-y-6">
            {title && (
              <div className="border-b border-hairline pb-3">
                <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-ink sm:text-[26px]">
                  {title}
                </h1>
              </div>
            )}
            {children || <Outlet />}
          </div>
        </main>
      </div>
    </div>
  );
}
