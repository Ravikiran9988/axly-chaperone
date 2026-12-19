"""Service layer for Super Admin global security governance configuration."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models.enums import (
    AuditEventType,
    ExecutionStatus,
    PolicyDecision,
    VerificationStatus,
)
from app.models.security_settings import SecuritySetting
from app.schemas.security_settings import SecuritySettingsResponse, SecuritySettingsUpdateRequest
from app.security.authentication import AdminPrincipal
from app.services.audit_service import AuditService


class SecuritySettingsService:
    """Manages non-secret global security posture with strict Super Admin audit logging."""

    def __init__(self, *, audit_service: AuditService | None = None) -> None:
        self._audit = audit_service or AuditService()

    async def get_or_init(
        self,
        session: AsyncSession,
        *,
        settings: Settings,
    ) -> SecuritySetting:
        """Fetch the singleton global security setting row or initialize defaults."""
        row = (
            await session.execute(select(SecuritySetting).where(SecuritySetting.id == 1))
        ).scalar_one_or_none()
        if row is not None:
            return row

        row = SecuritySetting(
            id=1,
            approval_ttl_seconds=settings.approval_ttl_seconds,
            admin_session_ttl_seconds=settings.admin_session_ttl_seconds,
            require_approval_for_high_risk=True,
            evaluation_default_scenarios_per_category=3,
            evaluation_max_scenarios_per_run=150,
            evaluation_allow_llm_assist=False,
            updated_by="system:defaults",
        )
        session.add(row)
        try:
            await session.commit()
            await session.refresh(row)
            return row
        except IntegrityError:
            await session.rollback()
            existing = (
                await session.execute(select(SecuritySetting).where(SecuritySetting.id == 1))
            ).scalar_one()
            return existing

    def to_response(self, row: SecuritySetting, *, settings: Settings) -> SecuritySettingsResponse:
        """Convert DB record + safe runtime posture flags into an API response without secrets."""
        return SecuritySettingsResponse(
            approval_ttl_seconds=row.approval_ttl_seconds,
            admin_session_ttl_seconds=row.admin_session_ttl_seconds,
            require_approval_for_high_risk=row.require_approval_for_high_risk,
            evaluation_default_scenarios_per_category=row.evaluation_default_scenarios_per_category,
            evaluation_max_scenarios_per_run=row.evaluation_max_scenarios_per_run,
            evaluation_allow_llm_assist=row.evaluation_allow_llm_assist,
            updated_by=row.updated_by,
            updated_at=row.updated_at,
            environment=settings.env,
            csrf_enforced=True,
            rate_limit_enabled=settings.rate_limit_enabled,
            rate_limit_requests=settings.rate_limit_requests,
            rate_limit_window_seconds=settings.rate_limit_window_seconds,
            audit_append_only=True,
            pepper_configured=settings.get_api_key_pepper() is not None,
        )

    async def update_settings(
        self,
        session: AsyncSession,
        *,
        payload: SecuritySettingsUpdateRequest,
        actor: AdminPrincipal,
        settings: Settings,
        correlation_id: str,
    ) -> SecuritySetting:
        """Update mutable global security posture parameters and audit the change."""
        row = await self.get_or_init(session, settings=settings)
        changes: dict[str, dict[str, object]] = {}

        for field_name in (
            "approval_ttl_seconds",
            "admin_session_ttl_seconds",
            "require_approval_for_high_risk",
            "evaluation_default_scenarios_per_category",
            "evaluation_max_scenarios_per_run",
            "evaluation_allow_llm_assist",
        ):
            new_val = getattr(payload, field_name)
            if new_val is not None:
                old_val = getattr(row, field_name)
                if new_val != old_val:
                    changes[field_name] = {"old": old_val, "new": new_val}
                    setattr(row, field_name, new_val)

        now = datetime.now(UTC)
        row.updated_by = actor.reviewer_id
        row.updated_at = now
        await session.commit()
        await session.refresh(row)

        await self._audit.record_event(
            session,
            correlation_id=correlation_id,
            agent_id=None,
            tool_name="security_settings",
            action="update_settings",
            resource="security_settings/global",
            decision=PolicyDecision.ALLOW,
            reason=f"Updated global security settings by '{actor.reviewer_id}'.",
            policy_id=None,
            policy_version=None,
            policy_metadata={"changed_fields": changes},
            reviewer_id=actor.reviewer_id,
            reviewed_at=now,
            execution_status=ExecutionStatus.EXECUTED,
            verification_status=VerificationStatus.VERIFIED,
            event_type=AuditEventType.SECURITY_SETTINGS_UPDATED,
        )
        return row
