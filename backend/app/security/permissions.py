"""Centralized RBAC permission definitions and role-to-permission matrix."""

from __future__ import annotations

from enum import StrEnum

from app.models.enums import AdminRole


class Permission(StrEnum):
    """Granular administrative and operational permissions enforced server-side."""

    DASHBOARD_SUPER_ADMIN_VIEW = "dashboard:super_admin:view"
    DASHBOARD_NORMAL_ADMIN_VIEW = "dashboard:normal_admin:view"
    HEALTH_VIEW = "health:view"

    ADMIN_USERS_MANAGE = "admin_users:manage"
    ADMIN_ROLES_ASSIGN = "admin_roles:assign"
    ADMIN_ACCOUNTS_DISABLE = "admin_accounts:disable"
    ADMIN_SESSIONS_REVOKE = "admin_sessions:revoke"

    SECURITY_SETTINGS_VIEW = "security_settings:view"
    SECURITY_SETTINGS_MANAGE = "security_settings:manage"

    AGENTS_VIEW = "agents:view"
    AGENTS_MANAGE = "agents:manage"

    TOOLS_VIEW = "tools:view"
    TOOLS_MANAGE = "tools:manage"

    POLICIES_VIEW = "policies:view"
    POLICIES_MANAGE = "policies:manage"

    APPROVALS_VIEW = "approvals:view"
    APPROVALS_PROCESS = "approvals:process"

    MCP_TOOLS_EXECUTE = "mcp_tools:execute"

    AUDIT_VIEW = "audit:view"
    AUDIT_SYSTEM_SCOPE_VIEW = "audit:system_scope:view"
    AUDIT_INTEGRITY_VERIFY = "audit:integrity:verify"

    EVALUATION_VIEW = "evaluation:view"
    EVALUATION_RUN = "evaluation:run"
    EVALUATION_MANAGE = "evaluation:manage"


_SUPER_ADMIN_PERMISSIONS: frozenset[Permission] = frozenset(Permission)

_NORMAL_ADMIN_PERMISSIONS: frozenset[Permission] = frozenset(
    {
        Permission.DASHBOARD_NORMAL_ADMIN_VIEW,
        Permission.HEALTH_VIEW,
        Permission.AGENTS_VIEW,
        Permission.TOOLS_VIEW,
        Permission.POLICIES_VIEW,
        Permission.APPROVALS_VIEW,
        Permission.APPROVALS_PROCESS,
        Permission.MCP_TOOLS_EXECUTE,
        Permission.AUDIT_VIEW,
    }
)

_APPROVER_PERMISSIONS: frozenset[Permission] = frozenset(
    {
        Permission.DASHBOARD_NORMAL_ADMIN_VIEW,
        Permission.HEALTH_VIEW,
        Permission.AGENTS_VIEW,
        Permission.TOOLS_VIEW,
        Permission.POLICIES_VIEW,
        Permission.APPROVALS_VIEW,
        Permission.APPROVALS_PROCESS,
        Permission.MCP_TOOLS_EXECUTE,
        Permission.AUDIT_VIEW,
    }
)

_VIEWER_PERMISSIONS: frozenset[Permission] = frozenset(
    {
        Permission.DASHBOARD_NORMAL_ADMIN_VIEW,
        Permission.HEALTH_VIEW,
        Permission.AGENTS_VIEW,
        Permission.TOOLS_VIEW,
        Permission.POLICIES_VIEW,
        Permission.APPROVALS_VIEW,
        Permission.AUDIT_VIEW,
    }
)

ROLE_PERMISSIONS: dict[AdminRole, frozenset[Permission]] = {
    AdminRole.SUPER_ADMIN: _SUPER_ADMIN_PERMISSIONS,
    AdminRole.NORMAL_ADMIN: _NORMAL_ADMIN_PERMISSIONS,
    AdminRole.APPROVER: _APPROVER_PERMISSIONS,
    AdminRole.VIEWER: _VIEWER_PERMISSIONS,
}


def has_permission(role: AdminRole, permission: Permission) -> bool:
    """Return True if the server-verified role grants the specified permission."""
    return permission in ROLE_PERMISSIONS.get(role, frozenset())


def get_role_permissions(role: AdminRole) -> list[str]:
    """Return sorted permission identifiers granted to the specified role."""
    return sorted(p.value for p in ROLE_PERMISSIONS.get(role, frozenset()))
