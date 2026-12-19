"""Authorization and RBAC separation dependencies for control-plane and gateway endpoints."""

from __future__ import annotations

from collections.abc import Callable, Coroutine
from typing import Any

from fastapi import Depends

from app.core.exceptions import AuthenticationError, AuthorizationError
from app.models.enums import VerificationStatus
from app.security.authentication import AdminPrincipal, AgentAuthResult, authenticate_admin
from app.security.permissions import Permission, has_permission


async def require_admin(
    principal: AdminPrincipal = Depends(authenticate_admin),
) -> AdminPrincipal:
    """Enforce authenticated administrative identity across all RBAC roles."""
    if not principal.authenticated:
        raise AuthorizationError("Administrative access required.")
    return principal


def ensure_permission(
    principal: AdminPrincipal,
    permission: Permission,
    *,
    detail: str | None = None,
) -> AdminPrincipal:
    """Enforce a server-verified RBAC permission against an authenticated principal."""
    if not has_permission(principal.role, permission):
        raise AuthorizationError(
            detail
            or (f"Role '{principal.role.value}' lacks required permission '{permission.value}'."),
            code="INSUFFICIENT_ROLE",
        )
    return principal


def require_permission(
    permission: Permission,
    *,
    detail: str | None = None,
) -> Callable[..., Coroutine[Any, Any, AdminPrincipal]]:
    """Return a FastAPI dependency enforcing a specific server-verified RBAC permission."""

    async def _dependency(
        principal: AdminPrincipal = Depends(require_admin),
    ) -> AdminPrincipal:
        return ensure_permission(principal, permission, detail=detail)

    return _dependency


async def require_approver(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce approval authority (normal_admin, approver, or super_admin role required)."""
    return ensure_permission(
        principal,
        Permission.APPROVALS_PROCESS,
        detail=(
            "Role 'normal_admin', 'approver', or 'super_admin' is required for "
            "approval and execution actions."
        ),
    )


async def require_super_admin(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce full administrative authority (super_admin role required)."""
    return ensure_permission(
        principal,
        Permission.ADMIN_USERS_MANAGE,
        detail="Role 'super_admin' is required for administrative configuration changes.",
    )


async def require_admin_users_manage(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce administrator account management permission (super_admin only)."""
    return ensure_permission(
        principal,
        Permission.ADMIN_USERS_MANAGE,
        detail="Role 'super_admin' is required to manage administrator accounts.",
    )


async def require_admin_sessions_revoke(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce administrator session inspection and revocation permission (super_admin only)."""
    return ensure_permission(
        principal,
        Permission.ADMIN_SESSIONS_REVOKE,
        detail="Role 'super_admin' is required to manage administrator sessions.",
    )


async def require_security_settings_view(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce permission to view global security settings (super_admin only)."""
    return ensure_permission(
        principal,
        Permission.SECURITY_SETTINGS_VIEW,
        detail="Role 'super_admin' is required to view global security settings.",
    )


async def require_security_settings_manage(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce permission to modify global security settings (super_admin only)."""
    return ensure_permission(
        principal,
        Permission.SECURITY_SETTINGS_MANAGE,
        detail="Role 'super_admin' is required to modify global security settings.",
    )


async def require_evaluation_view(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce permission to view dynamic security evaluations (super_admin only)."""
    return ensure_permission(
        principal,
        Permission.EVALUATION_VIEW,
        detail="Role 'super_admin' is required to access security evaluation reports.",
    )


async def require_evaluation_run(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce permission to launch dynamic security evaluations (super_admin only)."""
    return ensure_permission(
        principal,
        Permission.EVALUATION_RUN,
        detail="Role 'super_admin' is required to execute security evaluations.",
    )


async def require_audit_integrity(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce permission to trigger full audit chain verification (super_admin only)."""
    return ensure_permission(
        principal,
        Permission.AUDIT_INTEGRITY_VERIFY,
        detail="Role 'super_admin' is required to run full audit chain verification.",
    )


async def require_super_admin_dashboard(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce permission to access the Super Admin system overview (super_admin only)."""
    return ensure_permission(
        principal,
        Permission.DASHBOARD_SUPER_ADMIN_VIEW,
        detail="Role 'super_admin' is required to view the Super Admin dashboard.",
    )


async def require_normal_admin_dashboard(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce permission to access the operational dashboard."""
    return ensure_permission(
        principal,
        Permission.DASHBOARD_NORMAL_ADMIN_VIEW,
        detail="Role is not permitted to access operational dashboard metrics.",
    )


async def require_agents_manage(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce permission to register or modify AI agents (super_admin only)."""
    return ensure_permission(
        principal,
        Permission.AGENTS_MANAGE,
        detail="Role 'super_admin' is required for agent configuration changes.",
    )


async def require_tools_manage(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce permission to register or modify tool definitions (super_admin only)."""
    return ensure_permission(
        principal,
        Permission.TOOLS_MANAGE,
        detail="Role 'super_admin' is required for tool registry changes.",
    )


async def require_policies_manage(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce permission to create or update authorization policies (super_admin only)."""
    return ensure_permission(
        principal,
        Permission.POLICIES_MANAGE,
        detail="Role 'super_admin' is required for policy configuration changes.",
    )


async def require_mcp_execute(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce permission to execute permitted MCP tool operations."""
    return ensure_permission(
        principal,
        Permission.MCP_TOOLS_EXECUTE,
        detail=(
            "Role 'normal_admin', 'approver', or 'super_admin' is required for MCP tool execution."
        ),
    )


async def require_evaluation_manage(
    principal: AdminPrincipal = Depends(require_admin),
) -> AdminPrincipal:
    """Enforce permission to manage dynamic evaluation configuration (super_admin only)."""
    return ensure_permission(
        principal,
        Permission.EVALUATION_MANAGE,
        detail="Role 'super_admin' is required to manage evaluation settings.",
    )


def enforce_agent_access(auth_result: AgentAuthResult) -> None:
    """Raise appropriate 401 or 403 exception when agent auth fails or agent is disabled."""
    if auth_result.authenticated and auth_result.agent is not None:
        return
    if auth_result.verification_status == VerificationStatus.AGENT_DISABLED:
        raise AuthorizationError(
            auth_result.failure_reason or "Agent is disabled.",
            code="AGENT_DISABLED",
        )
    raise AuthenticationError(
        auth_result.failure_reason or "Invalid or missing agent API key.",
        code="INVALID_AGENT_CREDENTIALS",
    )
