"""Super Admin API endpoints for non-secret global security governance configuration."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.database import get_db_session
from app.schemas.security_settings import SecuritySettingsResponse, SecuritySettingsUpdateRequest
from app.security.authentication import AdminPrincipal, resolve_settings
from app.security.authorization import (
    require_security_settings_manage,
    require_security_settings_view,
)
from app.services.security_settings_service import SecuritySettingsService

router = APIRouter(prefix="/api/v1/security-settings", tags=["Security Settings"])
_settings_service = SecuritySettingsService()


@router.get(
    "",
    response_model=SecuritySettingsResponse,
    summary="Read global security settings and sanitized posture (Super Admin only)",
)
async def get_security_settings(
    _principal: AdminPrincipal = Depends(require_security_settings_view),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(resolve_settings),
) -> SecuritySettingsResponse:
    """Return global security settings without exposing any environment secrets or peppers."""
    row = await _settings_service.get_or_init(session, settings=settings)
    return _settings_service.to_response(row, settings=settings)


@router.patch(
    "",
    response_model=SecuritySettingsResponse,
    summary="Update global security governance parameters (Super Admin only)",
)
async def update_security_settings(
    request: Request,
    payload: SecuritySettingsUpdateRequest,
    principal: AdminPrincipal = Depends(require_security_settings_manage),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(resolve_settings),
) -> SecuritySettingsResponse:
    """Persist mutable global security configuration changes and log to immutable audit trail."""
    correlation_id = getattr(request.state, "correlation_id", None) or str(uuid.uuid4())
    row = await _settings_service.update_settings(
        session,
        payload=payload,
        actor=principal,
        settings=settings,
        correlation_id=correlation_id,
    )
    return _settings_service.to_response(row, settings=settings)
