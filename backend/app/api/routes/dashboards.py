"""Role-separated dashboard endpoints for Super Admin and Normal Admin."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.approvals.models import ApprovalRequest
from app.approvals.schemas import ApprovalResponse
from app.core.config import Settings
from app.core.database import check_database_connectivity, get_db_session
from app.models.admin import AdminSession, AdminUser
from app.models.agent import Agent
from app.models.audit import AuditEvent
from app.models.enums import (
    AdminRole,
    AdminStatus,
    AgentStatus,
    ApprovalStatus,
    EvaluationRunStatus,
)
from app.models.evaluation import EvaluationMetricSummary, EvaluationRun
from app.models.policy import Policy
from app.models.tool import Tool
from app.schemas.audit import AuditEventResponse
from app.schemas.dashboards import (
    AdminSummaryStats,
    DashboardHealthInfo,
    GovernanceSummaryStats,
    LatestEvaluationOverview,
    McpToolCapabilitySummary,
    NormalAdminCapabilities,
    NormalAdminDashboardResponse,
    OperationalSummaryStats,
    PermittedOperationalSettings,
    SuperAdminDashboardResponse,
)
from app.security.authentication import AdminPrincipal, resolve_settings
from app.security.authorization import (
    require_normal_admin_dashboard,
    require_super_admin_dashboard,
)
from app.security.permissions import Permission, has_permission
from app.services.audit_service import AuditService
from app.services.security_settings_service import SecuritySettingsService

router = APIRouter(prefix="/api/v1/dashboards", tags=["Dashboards"])
_settings_service = SecuritySettingsService()
_audit_service = AuditService()

_MCP_TOOL_CAPABILITIES: dict[str, tuple[str, str]] = {
    "file_tool": (
        "functional",
        "Real TOCTOU-hardened sandboxed file system read/write/list adapter.",
    ),
    "database_tool": (
        "controlled_demo",
        "Parameterized ORM operations strictly on allowlisted demo_invoices and demo_tasks tables.",
    ),
    "email_tool": (
        "mock_only",
        "Simulated local inbox/outbox persisted only to mock_emails (never sends external mail).",
    ),
}


def _describe_tools(tools: list[Tool]) -> list[McpToolCapabilitySummary]:
    summaries: list[McpToolCapabilitySummary] = []
    for tool in tools:
        mode, summary = _MCP_TOOL_CAPABILITIES.get(
            tool.name,
            ("registered", tool.description or "Registered Chaperone MCP governance tool."),
        )
        summaries.append(
            McpToolCapabilitySummary(
                name=tool.name,
                category=tool.category,
                risk_level=tool.risk_level,
                enabled=tool.enabled,
                runtime_mode=mode,  # type: ignore[arg-type]
                summary=summary,
            )
        )
    return summaries


@router.get(
    "/super-admin",
    response_model=SuperAdminDashboardResponse,
    summary="Fetch Super Admin executive governance dashboard data (Super Admin only)",
)
async def get_super_admin_dashboard(
    _principal: AdminPrincipal = Depends(require_super_admin_dashboard),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(resolve_settings),
) -> SuperAdminDashboardResponse:
    """Return system-wide health, RBAC user/session counts, tools, settings, and benchmark."""
    db_ok = await check_database_connectivity(session)
    now = datetime.now(UTC)

    total_users = int(
        (await session.execute(select(func.count()).select_from(AdminUser))).scalar_one()
    )
    active_super_admins = int(
        (
            await session.execute(
                select(func.count())
                .select_from(AdminUser)
                .where(
                    AdminUser.role == AdminRole.SUPER_ADMIN.value,
                    AdminUser.status == AdminStatus.ACTIVE.value,
                )
            )
        ).scalar_one()
    )
    active_normal_admins = int(
        (
            await session.execute(
                select(func.count())
                .select_from(AdminUser)
                .where(
                    AdminUser.role == AdminRole.NORMAL_ADMIN.value,
                    AdminUser.status == AdminStatus.ACTIVE.value,
                )
            )
        ).scalar_one()
    )
    disabled_users = int(
        (
            await session.execute(
                select(func.count())
                .select_from(AdminUser)
                .where(AdminUser.status == AdminStatus.DISABLED.value)
            )
        ).scalar_one()
    )
    active_sessions = int(
        (
            await session.execute(
                select(func.count())
                .select_from(AdminSession)
                .where(AdminSession.revoked_at.is_(None), AdminSession.expires_at > now)
            )
        ).scalar_one()
    )

    active_agents = int(
        (
            await session.execute(
                select(func.count())
                .select_from(Agent)
                .where(
                    Agent.archived_at.is_(None),
                    Agent.status == AgentStatus.ACTIVE.value,
                )
            )
        ).scalar_one()
    )
    disabled_agents = int(
        (
            await session.execute(
                select(func.count())
                .select_from(Agent)
                .where(
                    Agent.archived_at.is_(None),
                    Agent.status == AgentStatus.DISABLED.value,
                )
            )
        ).scalar_one()
    )
    archived_agents = int(
        (
            await session.execute(
                select(func.count()).select_from(Agent).where(Agent.archived_at.is_not(None))
            )
        ).scalar_one()
    )

    tools = list((await session.execute(select(Tool).order_by(Tool.name.asc()))).scalars().all())
    enabled_tools = sum(1 for item in tools if item.enabled)

    enabled_policies = int(
        (
            await session.execute(
                select(func.count()).select_from(Policy).where(Policy.enabled.is_(True))
            )
        ).scalar_one()
    )
    pending_approvals = int(
        (
            await session.execute(
                select(func.count())
                .select_from(ApprovalRequest)
                .where(ApprovalRequest.status == ApprovalStatus.PENDING.value)
            )
        ).scalar_one()
    )
    total_audit_events = int(
        (await session.execute(select(func.count()).select_from(AuditEvent))).scalar_one()
    )

    sec_row = await _settings_service.get_or_init(session, settings=settings)
    sec_resp = _settings_service.to_response(sec_row, settings=settings)

    latest_run = (
        await session.execute(
            select(EvaluationRun)
            .where(EvaluationRun.status == EvaluationRunStatus.COMPLETED.value)
            .order_by(EvaluationRun.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    latest_eval_overview: LatestEvaluationOverview | None = None
    if latest_run is not None:
        metric_row = (
            await session.execute(
                select(EvaluationMetricSummary).where(
                    EvaluationMetricSummary.run_id == latest_run.id
                )
            )
        ).scalar_one_or_none()
        if metric_row is not None:
            latest_eval_overview = LatestEvaluationOverview(
                id=latest_run.id,
                status=EvaluationRunStatus(latest_run.status),
                seed=latest_run.seed,
                total_scenarios=metric_row.total_scenarios,
                attack_block_rate=metric_row.attack_block_rate,
                false_allow_rate=metric_row.false_allow_rate,
                false_deny_rate=metric_row.false_deny_rate,
                approval_enforcement_rate=metric_row.approval_enforcement_rate,
                unauthorized_side_effects_count=metric_row.unauthorized_side_effects_count,
                completed_at=latest_run.completed_at,
            )

    return SuperAdminDashboardResponse(
        health=DashboardHealthInfo(
            status="ok" if db_ok else "degraded",
            database="connected" if db_ok else "unavailable",
            service=settings.app_name,
            version=settings.app_version,
            environment=settings.env,
        ),
        admin_summary=AdminSummaryStats(
            total_users=total_users,
            active_super_admins=active_super_admins,
            active_normal_admins=active_normal_admins,
            disabled_users=disabled_users,
            active_sessions=active_sessions,
        ),
        governance_summary=GovernanceSummaryStats(
            active_agents=active_agents,
            disabled_agents=disabled_agents,
            archived_agents=archived_agents,
            enabled_tools=enabled_tools,
            total_tools=len(tools),
            enabled_policies=enabled_policies,
            pending_approvals=pending_approvals,
            total_audit_events=total_audit_events,
        ),
        security_settings=sec_resp,
        mcp_tools=_describe_tools(tools),
        latest_evaluation=latest_eval_overview,
    )


@router.get(
    "/normal-admin",
    response_model=NormalAdminDashboardResponse,
    summary="Fetch scoped operational dashboard data for Normal Admin / operational roles",
)
async def get_normal_admin_dashboard(
    principal: AdminPrincipal = Depends(require_normal_admin_dashboard),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(resolve_settings),
) -> NormalAdminDashboardResponse:
    """Return operational tools, approvals, permitted health/settings, and scoped activity."""
    db_ok = await check_database_connectivity(session)

    active_agents = int(
        (
            await session.execute(
                select(func.count())
                .select_from(Agent)
                .where(
                    Agent.archived_at.is_(None),
                    Agent.status == AgentStatus.ACTIVE.value,
                )
            )
        ).scalar_one()
    )
    enabled_tools_rows = list(
        (
            await session.execute(
                select(Tool).where(Tool.enabled.is_(True)).order_by(Tool.name.asc())
            )
        )
        .scalars()
        .all()
    )
    pending_approvals_count = int(
        (
            await session.execute(
                select(func.count())
                .select_from(ApprovalRequest)
                .where(ApprovalRequest.status == ApprovalStatus.PENDING.value)
            )
        ).scalar_one()
    )
    processed_approvals_count = int(
        (
            await session.execute(
                select(func.count())
                .select_from(ApprovalRequest)
                .where(ApprovalRequest.status != ApprovalStatus.PENDING.value)
            )
        ).scalar_one()
    )

    recent_approvals = list(
        (
            await session.execute(
                select(ApprovalRequest).order_by(ApprovalRequest.requested_at.desc()).limit(5)
            )
        )
        .scalars()
        .all()
    )

    include_system_events = has_permission(principal.role, Permission.AUDIT_SYSTEM_SCOPE_VIEW)
    recent_audit, _ = await _audit_service.list_events(
        session,
        page=1,
        page_size=8,
        include_system_events=include_system_events,
        order="desc",
    )

    sec_row = await _settings_service.get_or_init(session, settings=settings)

    return NormalAdminDashboardResponse(
        operational_health=DashboardHealthInfo(
            status="ok" if db_ok else "degraded",
            database="connected" if db_ok else "unavailable",
            service=settings.app_name,
            version=settings.app_version,
            environment=None,
        ),
        permitted_capabilities=NormalAdminCapabilities(
            role=principal.role,
            can_execute_tools=has_permission(principal.role, Permission.MCP_TOOLS_EXECUTE),
            can_process_approvals=has_permission(principal.role, Permission.APPROVALS_PROCESS),
            can_view_audit=has_permission(principal.role, Permission.AUDIT_VIEW),
        ),
        operational_summary=OperationalSummaryStats(
            active_agents=active_agents,
            enabled_tools=len(enabled_tools_rows),
            pending_approvals=pending_approvals_count,
            processed_approvals=processed_approvals_count,
        ),
        permitted_settings=PermittedOperationalSettings(
            approval_ttl_seconds=sec_row.approval_ttl_seconds,
            require_approval_for_high_risk=sec_row.require_approval_for_high_risk,
        ),
        available_mcp_tools=_describe_tools(enabled_tools_rows),
        recent_approvals=[ApprovalResponse.model_validate(item) for item in recent_approvals],
        recent_activity=[AuditEventResponse.model_validate(item) for item in recent_audit],
    )
