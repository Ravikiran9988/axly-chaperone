import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { ProtectedRoute } from '../components/layout/ProtectedRoute';
import { Landing } from '../pages/Landing';
import { Login } from '../pages/Login';
import { Overview } from '../pages/Overview';
import { NormalAdminDashboard } from '../pages/NormalAdminDashboard';
import { AdminUsers } from '../pages/AdminUsers';
import { SecuritySettings } from '../pages/SecuritySettings';
import { SecurityEvaluation } from '../pages/SecurityEvaluation';
import { Agents } from '../pages/Agents';
import { AgentDetails } from '../pages/AgentDetails';
import { AgentPlayground } from '../pages/AgentPlayground';
import { Tools } from '../pages/Tools';
import { Policies } from '../pages/Policies';
import { Approvals } from '../pages/Approvals';
import { SecurityEvents } from '../pages/SecurityEvents';
import { AuditLogs } from '../pages/AuditLogs';
import { Settings } from '../pages/Settings';
import { ROLES } from '../utils/rbac';

function ProtectedPage({
  title,
  breadcrumbs,
  allowedRoles = null,
  requiredPermission = null,
  children,
}) {
  return (
    <ProtectedRoute allowedRoles={allowedRoles} requiredPermission={requiredPermission}>
      <AppShell title={title} breadcrumbs={breadcrumbs}>
        {children}
      </AppShell>
    </ProtectedRoute>
  );
}

export function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route
        path="/overview"
        element={
          <ProtectedPage
            title="Overview"
            breadcrumbs={[{ label: 'Overview' }]}
            allowedRoles={[ROLES.SUPER_ADMIN, ROLES.APPROVER, ROLES.VIEWER]}
          >
            <Overview />
          </ProtectedPage>
        }
      />
      <Route
        path="/ops"
        element={
          <ProtectedPage
            title="Operational Overview"
            breadcrumbs={[{ label: 'Operational Overview' }]}
            allowedRoles={[ROLES.NORMAL_ADMIN, ROLES.SUPER_ADMIN, ROLES.APPROVER, ROLES.VIEWER]}
            requiredPermission="dashboard:normal_admin:view"
          >
            <NormalAdminDashboard />
          </ProtectedPage>
        }
      />
      <Route
        path="/admin/users"
        element={
          <ProtectedPage
            title="Administrator Accounts & Sessions"
            breadcrumbs={[{ label: 'Overview', to: '/overview' }, { label: 'Admin & Sessions' }]}
            allowedRoles={[ROLES.SUPER_ADMIN]}
            requiredPermission="admin_users:manage"
          >
            <AdminUsers />
          </ProtectedPage>
        }
      />
      <Route
        path="/security-settings"
        element={
          <ProtectedPage
            title="Global Security Settings"
            breadcrumbs={[{ label: 'Overview', to: '/overview' }, { label: 'Security Settings' }]}
            allowedRoles={[ROLES.SUPER_ADMIN]}
            requiredPermission="security_settings:view"
          >
            <SecuritySettings />
          </ProtectedPage>
        }
      />
      <Route
        path="/evaluation"
        element={
          <ProtectedPage
            title="Dynamic Security Evaluation"
            breadcrumbs={[
              { label: 'Overview', to: '/overview' },
              { label: 'Security Evaluation' },
            ]}
            allowedRoles={[ROLES.SUPER_ADMIN]}
            requiredPermission="evaluation:view"
          >
            <SecurityEvaluation />
          </ProtectedPage>
        }
      />
      <Route
        path="/agents"
        element={
          <ProtectedPage
            title="Agents"
            breadcrumbs={[{ label: 'Workspace' }, { label: 'Agents' }]}
          >
            <Agents />
          </ProtectedPage>
        }
      />
      <Route
        path="/agents/:agentId"
        element={
          <ProtectedPage
            title="Agent Details"
            breadcrumbs={[
              { label: 'Agents', to: '/agents' },
              { label: 'Details' },
            ]}
          >
            <AgentDetails />
          </ProtectedPage>
        }
      />
      <Route
        path="/playground"
        element={
          <ProtectedPage
            title="Agent Playground"
            breadcrumbs={[{ label: 'Agent Playground' }]}
          >
            <AgentPlayground />
          </ProtectedPage>
        }
      />
      <Route
        path="/tools"
        element={
          <ProtectedPage
            title="Tools"
            breadcrumbs={[{ label: 'Tools' }]}
          >
            <Tools />
          </ProtectedPage>
        }
      />
      <Route
        path="/policies"
        element={
          <ProtectedPage
            title="Policies"
            breadcrumbs={[{ label: 'Policies' }]}
          >
            <Policies />
          </ProtectedPage>
        }
      />
      <Route
        path="/approvals"
        element={
          <ProtectedPage
            title="Approval Center"
            breadcrumbs={[{ label: 'Approvals' }]}
          >
            <Approvals />
          </ProtectedPage>
        }
      />
      <Route
        path="/security-events"
        element={
          <ProtectedPage
            title="Security Events"
            breadcrumbs={[{ label: 'Security Events' }]}
          >
            <SecurityEvents />
          </ProtectedPage>
        }
      />
      <Route
        path="/audit-logs"
        element={
          <ProtectedPage
            title="Audit Logs"
            breadcrumbs={[{ label: 'Audit Logs' }]}
          >
            <AuditLogs />
          </ProtectedPage>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedPage
            title="Settings & Health"
            breadcrumbs={[{ label: 'Settings' }]}
          >
            <Settings />
          </ProtectedPage>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
