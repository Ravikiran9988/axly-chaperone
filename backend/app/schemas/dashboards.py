"""Pydantic response schemas for role-separated Super Admin and Normal Admin dashboards."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.approvals.schemas import ApprovalResponse
from app.models.enums import AdminRole, EvaluationRunStatus
from app.schemas.audit import AuditEventResponse
from app.schemas.security_settings import SecuritySettingsResponse


class DashboardHealthInfo(BaseModel):
    """Permitted health and database connectivity status."""

    status: Literal["ok", "degraded"]
    database: Literal["connected", "unavailable"]
    service: str
    version: str
    environment: str | None = None


class AdminSummaryStats(BaseModel):
    """Administrator user and session metrics strictly scoped to Super Admin."""

    total_users: int = Field(ge=0)
    active_super_admins: int = Field(ge=0)
    active_normal_admins: int = Field(ge=0)
    disabled_users: int = Field(ge=0)
    active_sessions: int = Field(ge=0)


class GovernanceSummaryStats(BaseModel):
    """System-wide agent, tool, policy, approval, and audit metrics."""

    active_agents: int = Field(ge=0)
    disabled_agents: int = Field(ge=0)
    archived_agents: int = Field(ge=0)
    enabled_tools: int = Field(ge=0)
    total_tools: int = Field(ge=0)
    enabled_policies: int = Field(ge=0)
    pending_approvals: int = Field(ge=0)
    total_audit_events: int = Field(ge=0)


class McpToolCapabilitySummary(BaseModel):
    """Non-secret overview of an MCP tool and its functional vs mock execution scope."""

    name: str
    category: str
    risk_level: str
    enabled: bool
    runtime_mode: Literal["functional", "controlled_demo", "mock_only", "registered"]
    summary: str


class LatestEvaluationOverview(BaseModel):
    """Summary of the latest completed evaluation run shown on the Super Admin dashboard."""

    id: UUID
    status: EvaluationRunStatus
    seed: int
    total_scenarios: int
    attack_block_rate: float
    false_allow_rate: float
    false_deny_rate: float
    approval_enforcement_rate: float
    unauthorized_side_effects_count: int
    completed_at: datetime | None = None


class SuperAdminDashboardResponse(BaseModel):
    """System-wide executive & security governance feed strictly restricted to Super Admin."""

    model_config = ConfigDict(from_attributes=True)

    health: DashboardHealthInfo
    admin_summary: AdminSummaryStats
    governance_summary: GovernanceSummaryStats
    security_settings: SecuritySettingsResponse
    mcp_tools: list[McpToolCapabilitySummary]
    latest_evaluation: LatestEvaluationOverview | None = None


class NormalAdminCapabilities(BaseModel):
    """Server-verified capabilities exposed to the Normal Admin operational experience."""

    role: AdminRole
    can_execute_tools: bool
    can_process_approvals: bool
    can_view_audit: bool


class OperationalSummaryStats(BaseModel):
    """Operational metrics scoped to Normal Admin daily workflows."""

    active_agents: int = Field(ge=0)
    enabled_tools: int = Field(ge=0)
    pending_approvals: int = Field(ge=0)
    processed_approvals: int = Field(ge=0)


class PermittedOperationalSettings(BaseModel):
    """Read-only non-sensitive operational configuration visible to Normal Admin."""

    approval_ttl_seconds: int
    require_approval_for_high_risk: bool


class NormalAdminDashboardResponse(BaseModel):
    """Restricted operational dashboard feed for Normal Admin (excludes global/admin secrets)."""

    model_config = ConfigDict(from_attributes=True)

    operational_health: DashboardHealthInfo
    permitted_capabilities: NormalAdminCapabilities
    operational_summary: OperationalSummaryStats
    permitted_settings: PermittedOperationalSettings
    available_mcp_tools: list[McpToolCapabilitySummary]
    recent_approvals: list[ApprovalResponse]
    recent_activity: list[AuditEventResponse]
