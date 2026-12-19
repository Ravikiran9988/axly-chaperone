"""Read-only administrative API endpoints for append-only audit events."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.core.exceptions import AuthorizationError
from app.models.enums import AuditEventType, PolicyDecision, VerificationStatus
from app.schemas.audit import AuditEventResponse, AuditIntegrityResponse
from app.schemas.common import PaginatedResponse
from app.security.authentication import AdminPrincipal
from app.security.authorization import require_admin, require_audit_integrity
from app.security.permissions import Permission, has_permission
from app.services.audit_service import AuditService

router = APIRouter(
    prefix="/api/v1/audit-events",
    tags=["Audit Events"],
    dependencies=[Depends(require_admin)],
)
_audit_service = AuditService()
_SYSTEM_ONLY_AUDIT_TOOLS = frozenset({"admin_rbac", "security_settings", "security_evaluation"})


@router.get(
    "",
    response_model=PaginatedResponse[AuditEventResponse],
    summary="List immutable gateway audit events",
)
async def list_audit_events(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    agent_id: UUID | None = Query(default=None),
    tool_name: str | None = Query(default=None),
    decision: PolicyDecision | None = Query(default=None),
    correlation_id: str | None = Query(default=None),
    verification_status: VerificationStatus | None = Query(default=None),
    event_type: AuditEventType | None = Query(default=None),
    approval_id: UUID | None = Query(default=None),
    order: Literal["asc", "desc"] = Query(default="desc"),
    principal: AdminPrincipal = Depends(require_admin),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[AuditEventResponse]:
    """Query append-only gateway audit records within the caller's RBAC scope."""
    include_system_events = has_permission(principal.role, Permission.AUDIT_SYSTEM_SCOPE_VIEW)
    items, total = await _audit_service.list_events(
        session,
        page=page,
        page_size=page_size,
        agent_id=agent_id,
        tool_name=tool_name,
        decision=decision,
        correlation_id=correlation_id,
        verification_status=verification_status,
        event_type=event_type,
        approval_id=approval_id,
        include_system_events=include_system_events,
        order=order,
    )
    return PaginatedResponse.create(
        items=[AuditEventResponse.model_validate(item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/integrity",
    response_model=AuditIntegrityResponse,
    summary="Verify cryptographic chained integrity of audit events (Super Admin only)",
)
async def verify_audit_integrity(
    limit: int | None = Query(default=None, ge=1, le=50_000),
    _principal: AdminPrincipal = Depends(require_audit_integrity),
    session: AsyncSession = Depends(get_db_session),
) -> AuditIntegrityResponse:
    """Recompute chained SHA-256 digests from the earliest record onward."""
    result = await _audit_service.verify_integrity(session, limit=limit)
    return AuditIntegrityResponse.model_validate(result)


@router.get(
    "/{event_id}",
    response_model=AuditEventResponse,
    summary="Get a single audit event",
)
async def get_audit_event(
    event_id: UUID,
    principal: AdminPrincipal = Depends(require_admin),
    session: AsyncSession = Depends(get_db_session),
) -> AuditEventResponse:
    """Retrieve an immutable audit record by UUID within the caller's RBAC scope."""
    event = await _audit_service.get_event(session, event_id)
    if event.tool_name in _SYSTEM_ONLY_AUDIT_TOOLS and not has_permission(
        principal.role, Permission.AUDIT_SYSTEM_SCOPE_VIEW
    ):
        raise AuthorizationError(
            "Role is not permitted to inspect system-level administrative audit events.",
            code="INSUFFICIENT_ROLE",
        )
    return AuditEventResponse.model_validate(event)
