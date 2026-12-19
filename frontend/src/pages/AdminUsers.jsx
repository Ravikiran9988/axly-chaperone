import { useState } from 'react';
import { KeyRound, Plus, RefreshCw, ShieldOff, Trash2, UserPlus, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  useAdminSessionsQuery,
  useAdminUsersQuery,
  useCreateAdminUserMutation,
  useDeleteAdminUserMutation,
  useRevokeAdminSessionMutation,
  useRevokeUserSessionsMutation,
  useUpdateAdminUserMutation,
} from '../hooks/useAdminUsers';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { ErrorState } from '../components/ui/ErrorState';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { formatDateTime } from '../utils/formatters';
import { ROLE_LABELS, ROLES } from '../utils/rbac';

const ROLE_OPTIONS = [
  { value: ROLES.NORMAL_ADMIN, label: 'Normal Admin (Operational)' },
  { value: ROLES.SUPER_ADMIN, label: 'Super Admin (Full Governance)' },
  { value: ROLES.APPROVER, label: 'Approver (Legacy Operational)' },
  { value: ROLES.VIEWER, label: 'Viewer (Read-Only)' },
];

export function AdminUsers() {
  const { user: currentUser } = useAuth();
  const toast = useToast();

  const usersQuery = useAdminUsersQuery();
  const sessionsQuery = useAdminSessionsQuery({ active_only: false });

  const createMutation = useCreateAdminUserMutation();
  const updateMutation = useUpdateAdminUserMutation();
  const deleteMutation = useDeleteAdminUserMutation();
  const revokeUserMutation = useRevokeUserSessionsMutation();
  const revokeSessionMutation = useRevokeAdminSessionMutation();

  const [createOpen, setCreateOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState(ROLES.NORMAL_ADMIN);
  const [formError, setFormError] = useState('');

  const [statusConfirmTarget, setStatusConfirmTarget] = useState(null);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState(null);

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (username.trim().length < 2) {
      setFormError('Username must be at least 2 characters.');
      return;
    }
    if (password.length < 12) {
      setFormError('Password must be at least 12 characters per security policy.');
      return;
    }
    try {
      const created = await createMutation.mutateAsync({
        username: username.trim(),
        password,
        role,
      });
      toast.success('Administrator created', `${created.username} assigned role ${ROLE_LABELS[created.role] || created.role}.`);
      setCreateOpen(false);
      setUsername('');
      setPassword('');
      setRole(ROLES.NORMAL_ADMIN);
    } catch (err) {
      setFormError(err.message || 'Unable to create administrator account.');
    }
  };

  const handleRoleChange = async (targetUser, nextRole) => {
    if (nextRole === targetUser.role) return;
    try {
      await updateMutation.mutateAsync({
        userId: targetUser.id,
        payload: { role: nextRole },
      });
      toast.success(
        'Administrator role updated',
        `${targetUser.username} is now ${ROLE_LABELS[nextRole] || nextRole}. Active sessions revoked.`
      );
    } catch (err) {
      toast.error('Role update blocked', err.message || 'Unable to update role.');
    }
  };

  const handleConfirmStatusToggle = async () => {
    if (!statusConfirmTarget) return;
    const nextStatus = statusConfirmTarget.status === 'active' ? 'disabled' : 'active';
    try {
      await updateMutation.mutateAsync({
        userId: statusConfirmTarget.id,
        payload: { status: nextStatus },
      });
      toast.success(
        nextStatus === 'disabled' ? 'Account disabled' : 'Account enabled',
        nextStatus === 'disabled'
          ? `${statusConfirmTarget.username} disabled and active sessions revoked.`
          : `${statusConfirmTarget.username} restored to active status.`
      );
      setStatusConfirmTarget(null);
    } catch (err) {
      toast.error('Status update blocked', err.message || 'Unable to change account status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmTarget) return;
    try {
      const res = await deleteMutation.mutateAsync(deleteConfirmTarget.id);
      toast.success(
        'Administrator deleted',
        res?.message || `${deleteConfirmTarget.username} permanently deleted.`
      );
      setDeleteConfirmTarget(null);
    } catch (err) {
      toast.error('Deletion blocked', err.message || 'Unable to delete administrator account.');
    }
  };

  const handleRevokeAllUserSessions = async (targetUser) => {
    try {
      const res = await revokeUserMutation.mutateAsync(targetUser.id);
      toast.success('Sessions revoked', res.message);
    } catch (err) {
      toast.error('Session revocation failed', err.message);
    }
  };

  const handleRevokeSingleSession = async (sessionRow) => {
    try {
      const res = await revokeSessionMutation.mutateAsync(sessionRow.id);
      toast.success('Session revoked', res.message);
    } catch (err) {
      toast.error('Revocation failed', err.message);
    }
  };

  const users = usersQuery.data || [];
  const sessions = sessionsQuery.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-secondary">
          Manage Super Admin and Normal Admin accounts, assign roles, and revoke active sessions.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              usersQuery.refetch();
              sessionsQuery.refetch();
            }}
            isLoading={usersQuery.isFetching || sessionsQuery.isFetching}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Create Administrator
          </Button>
        </div>
      </div>

      {/* Administrator Accounts Table */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Administrator Directory</CardTitle>
            <CardDescription>
              Manage administrator roles, disable or delete non-sole accounts, and revoke active sessions. Self-modification and last Super Admin removal are blocked server-side.
            </CardDescription>
          </div>
          <Badge tone="info">{users.length} accounts</Badge>
        </CardHeader>
        <CardContent className="p-0">
          {usersQuery.isLoading ? (
            <div className="p-5">
              <Skeleton className="h-32 w-full" />
            </div>
          ) : usersQuery.isError ? (
            <div className="p-5">
              <ErrorState error={usersQuery.error} onRetry={usersQuery.refetch} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-hairline bg-rail text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                    <th className="px-4 py-2.5">Username</th>
                    <th className="px-4 py-2.5">Role</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Created</th>
                    <th className="px-4 py-2.5 text-right">Governance Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {users.map((row) => {
                    const isSelf = Boolean(
                      (currentUser?.userId && currentUser.userId === row.id) ||
                        (currentUser?.authScheme === 'session_cookie' &&
                          currentUser?.reviewerId &&
                          currentUser.reviewerId === row.username)
                    );
                    const isActive = row.status === 'active';
                    return (
                      <tr key={row.id} className="hover:bg-hovertint/50">
                        <td className="px-4 py-3 font-medium text-ink">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs sm:text-sm">{row.username}</span>
                            {isSelf && <Badge tone="info">You</Badge>}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            aria-label={`Role for ${row.username}`}
                            value={row.role}
                            disabled={isSelf || updateMutation.isPending}
                            onChange={(e) => handleRoleChange(row, e.target.value)}
                            className="rounded-control border border-hairline bg-inset px-2.5 py-1 text-xs font-medium text-ink focus:border-accent-text focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {ROLE_LABELS[opt.value] || opt.value}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge value={row.status} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-secondary tabular-nums">
                          {formatDateTime(row.created_at)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <Button
                              size="xs"
                              variant="outline"
                              disabled={revokeUserMutation.isPending}
                              onClick={() => handleRevokeAllUserSessions(row)}
                            >
                              <KeyRound className="h-3 w-3" aria-hidden="true" />
                              Revoke Sessions
                            </Button>
                            <Button
                              size="xs"
                              variant={isActive ? 'outline' : 'success'}
                              disabled={isSelf || updateMutation.isPending}
                              onClick={() => setStatusConfirmTarget(row)}
                            >
                              <ShieldOff className="h-3 w-3" aria-hidden="true" />
                              {isActive ? 'Disable' : 'Enable'}
                            </Button>
                            <Button
                              size="xs"
                              variant="danger"
                              disabled={isSelf || deleteMutation.isPending}
                              title={
                                isSelf
                                  ? 'Cannot delete your own active account'
                                  : `Delete ${row.username}`
                              }
                              onClick={() => setDeleteConfirmTarget(row)}
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              Delete
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Active & Recent Sessions Table */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Server-Managed Sessions</CardTitle>
            <CardDescription>
              Inspect active and historical HttpOnly administrative sessions without exposing token hashes or CSRF secrets.
            </CardDescription>
          </div>
          <Users className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        </CardHeader>
        <CardContent className="p-0">
          {sessionsQuery.isLoading ? (
            <div className="p-5">
              <Skeleton className="h-32 w-full" />
            </div>
          ) : sessionsQuery.isError ? (
            <div className="p-5">
              <ErrorState
                error={
                  sessionsQuery.error?.status === 404
                    ? {
                        ...sessionsQuery.error,
                        message:
                          'Session inventory endpoint (/api/v1/auth/sessions) returned 404 Not Found. Confirm the backend service has deployed the latest build and applied Alembic migrations.',
                      }
                    : sessionsQuery.error
                }
                onRetry={sessionsQuery.refetch}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-hairline bg-rail text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                    <th className="px-4 py-2.5">Principal</th>
                    <th className="px-4 py-2.5">Role</th>
                    <th className="px-4 py-2.5">State</th>
                    <th className="px-4 py-2.5">Expires</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {sessions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-5 text-center text-xs text-ink-secondary">
                        No sessions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    sessions.map((sess) => {
                      const isRevoked = Boolean(sess.revoked_at);
                      const isCurrent = Boolean(
                        currentUser?.sessionId && currentUser.sessionId === sess.id
                      );
                      return (
                        <tr key={sess.id} className="hover:bg-hovertint/50">
                          <td className="px-4 py-2.5 font-mono text-xs text-ink">
                            {sess.principal_id}
                            {isCurrent && (
                              <Badge tone="info" className="ml-2">
                                Current Session
                              </Badge>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-ink">
                            {ROLE_LABELS[sess.role] || sess.role}
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge tone={isRevoked ? 'danger' : 'success'}>
                              {isRevoked ? 'REVOKED' : 'ACTIVE'}
                            </Badge>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-xs text-ink-secondary tabular-nums">
                            {formatDateTime(sess.expires_at)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Button
                              size="xs"
                              variant="outline"
                              disabled={isRevoked || isCurrent || revokeSessionMutation.isPending}
                              onClick={() => handleRevokeSingleSession(sess)}
                            >
                              {isCurrent ? 'Active' : isRevoked ? 'Revoked' : 'Revoke'}
                            </Button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create Administrator Modal */}
      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setFormError('');
        }}
        title="Create Administrator Account"
        description="Provision an individual administrator identity under unified Chaperone RBAC."
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="create-admin-user-form"
              isLoading={createMutation.isPending}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Create Account
            </Button>
          </>
        }
      >
        <form id="create-admin-user-form" onSubmit={handleCreateSubmit} className="space-y-4">
          {formError && (
            <p
              role="alert"
              className="rounded-control border [border-color:var(--status-danger-border)] [background-color:var(--status-danger-bg)] px-3 py-2 text-xs font-medium [color:var(--status-danger-fg)]"
            >
              {formError}
            </p>
          )}
          <Input
            label="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="ops-admin"
            hint="2-64 characters: letters, numbers, dots, underscores, hyphens."
            data-autofocus
            required
          />
          <Input
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 12 characters"
            hint="Hashed with PBKDF2-HMAC-SHA256 before persistence."
            required
          />
          <Select
            label="Assigned Role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </form>
      </Modal>

      {/* Enable / Disable Account Confirmation */}
      <ConfirmDialog
        open={Boolean(statusConfirmTarget)}
        onClose={() => setStatusConfirmTarget(null)}
        onConfirm={handleConfirmStatusToggle}
        isLoading={updateMutation.isPending}
        variant={statusConfirmTarget?.status === 'active' ? 'danger' : 'success'}
        title={
          statusConfirmTarget?.status === 'active'
            ? `Disable ${statusConfirmTarget?.username}?`
            : `Enable ${statusConfirmTarget?.username}?`
        }
        message={
          statusConfirmTarget?.status === 'active'
            ? 'Disabling this account immediately prevents sign-in and revokes all of its active sessions.'
            : 'Re-enabling allows this administrator to authenticate again with existing credentials.'
        }
        confirmLabel={statusConfirmTarget?.status === 'active' ? 'Disable & Revoke' : 'Enable Account'}
      />

      {/* Delete Account Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteConfirmTarget)}
        onClose={() => setDeleteConfirmTarget(null)}
        onConfirm={handleConfirmDelete}
        isLoading={deleteMutation.isPending}
        variant="danger"
        title={`Delete ${deleteConfirmTarget?.username}?`}
        message="This permanently removes the administrator account and terminates all of its active sessions. Existing append-only audit logs remain intact, and removing yourself or the last active Super Admin is blocked."
        confirmLabel="Delete Account"
      />
    </div>
  );
}
