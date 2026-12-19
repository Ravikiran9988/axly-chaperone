import { Link, Navigate, useLocation } from 'react-router-dom';
import { Loader2, Shield, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ROLE_LABELS } from '../../utils/rbac';

export function ProtectedRoute({ children, allowedRoles = null, requiredPermission = null }) {
  const { isAuthenticated, isChecking, user, hasPermission, defaultHomeRoute } = useAuth();
  const location = useLocation();

  if (isChecking) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-canvas">
        <div className="flex h-10 w-10 items-center justify-center rounded-panel border border-strong bg-surface text-accent-text">
          <Shield className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="flex items-center gap-2 text-xs text-ink-secondary">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          <span>Verifying Chaperone administrative session...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  const roleMismatch =
    Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(user?.role);
  const permissionMissing = Boolean(requiredPermission) && !hasPermission(requiredPermission);

  if (roleMismatch || permissionMissing) {
    return (
      <div
        role="alert"
        className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4"
      >
        <div className="w-full max-w-md rounded-panel border border-hairline bg-surface p-6 text-center shadow-floating">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-panel border [border-color:var(--status-danger-border)] [background-color:var(--status-danger-bg)] [color:var(--status-danger-fg)]">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-semibold text-ink">Access Restricted</h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Signed in as{' '}
            <span className="font-medium text-ink">
              {ROLE_LABELS[user?.role] || user?.role || 'Administrator'}
            </span>
            . This administrative view requires Super Admin authorization.
          </p>
          <div className="mt-5">
            <Link
              to={defaultHomeRoute}
              className="inline-flex h-9 items-center justify-center rounded-control bg-accent px-4 text-sm font-medium text-accent-ink transition-colors duration-150 hover:bg-accent-hover"
            >
              Return to Authorized Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return children;
}
