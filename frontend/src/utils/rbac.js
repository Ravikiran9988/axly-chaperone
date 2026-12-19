export const ROLES = {
  SUPER_ADMIN: 'super_admin',
  NORMAL_ADMIN: 'normal_admin',
  APPROVER: 'approver',
  VIEWER: 'viewer',
};

export const ROLE_LABELS = {
  super_admin: 'Super Admin',
  normal_admin: 'Normal Admin',
  approver: 'Approver',
  viewer: 'Viewer',
};

export const ROLE_PERMISSIONS = {
  super_admin: [
    'dashboard:super_admin:view',
    'dashboard:normal_admin:view',
    'health:view',
    'admin_users:manage',
    'admin_roles:assign',
    'admin_accounts:disable',
    'admin_sessions:revoke',
    'security_settings:view',
    'security_settings:manage',
    'agents:view',
    'agents:manage',
    'tools:view',
    'tools:manage',
    'policies:view',
    'policies:manage',
    'approvals:view',
    'approvals:process',
    'mcp_tools:execute',
    'audit:view',
    'audit:system_scope:view',
    'audit:integrity:verify',
    'evaluation:view',
    'evaluation:run',
    'evaluation:manage',
  ],
  normal_admin: [
    'dashboard:normal_admin:view',
    'health:view',
    'agents:view',
    'tools:view',
    'policies:view',
    'approvals:view',
    'approvals:process',
    'mcp_tools:execute',
    'audit:view',
  ],
  approver: [
    'dashboard:normal_admin:view',
    'health:view',
    'agents:view',
    'tools:view',
    'policies:view',
    'approvals:view',
    'approvals:process',
    'mcp_tools:execute',
    'audit:view',
  ],
  viewer: [
    'dashboard:normal_admin:view',
    'health:view',
    'agents:view',
    'tools:view',
    'policies:view',
    'approvals:view',
    'audit:view',
  ],
};

export function getDefaultRouteForRole(role) {
  if (role === ROLES.NORMAL_ADMIN) return '/ops';
  return '/overview';
}

export function resolvePermissions(user) {
  if (!user) return [];
  if (Array.isArray(user.permissions) && user.permissions.length > 0) {
    return user.permissions;
  }
  return ROLE_PERMISSIONS[user.role] || [];
}

export function hasUserPermission(user, permission) {
  if (!user) return false;
  return resolvePermissions(user).includes(permission);
}
