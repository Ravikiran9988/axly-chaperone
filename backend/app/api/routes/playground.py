"""Administrative API endpoints for the interactive Agent Playground."""

from __future__ import annotations

import uuid

import httpx
from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.database import build_session_factory, get_db_session
from app.schemas.playground import (
    PlaygroundExecuteRequest,
    PlaygroundExecuteResponse,
    PlaygroundStatusResponse,
)
from app.security.authentication import AdminPrincipal, resolve_settings
from app.security.authorization import require_admin, require_mcp_execute
from app.services.playground_service import PlaygroundService

router = APIRouter(
    prefix="/api/v1/playground",
    tags=["Agent Playground"],
    dependencies=[Depends(require_admin)],
)
_playground_service = PlaygroundService()


def _resolve_session_factory(request: Request) -> async_sessionmaker[AsyncSession]:
    factory: async_sessionmaker[AsyncSession] | None = getattr(
        request.app.state, "session_factory", None
    )
    if factory is not None:
        return factory
    return build_session_factory(request.app.state.engine)


def _resolve_optional_http_client(request: Request) -> httpx.AsyncClient | None:
    return getattr(request.app.state, "playground_http_client", None)


@router.get(
    "/status",
    response_model=PlaygroundStatusResponse,
    summary="Inspect LLM configuration status and available MCP tools for Agent Playground",
)
async def get_playground_status(
    principal: AdminPrincipal = Depends(require_admin),
) -> PlaygroundStatusResponse:
    """Return safe, non-secret Playground runtime availability and permissions."""
    return _playground_service.get_status(principal=principal)


@router.post(
    "/execute",
    response_model=PlaygroundExecuteResponse,
    summary="Submit a natural-language prompt to an active agent over Chaperone MCP",
)
async def execute_playground_prompt(
    request: Request,
    payload: PlaygroundExecuteRequest,
    _principal: AdminPrincipal = Depends(require_mcp_execute),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(resolve_settings),
) -> PlaygroundExecuteResponse:
    """Run an interactive LLM prompt through authenticated MCP tools and policy governance."""
    correlation_id = getattr(request.state, "correlation_id", None) or str(uuid.uuid4())
    session_factory = _resolve_session_factory(request)
    http_client = _resolve_optional_http_client(request)
    return await _playground_service.execute_prompt(
        session=session,
        session_factory=session_factory,
        settings=settings,
        payload=payload,
        request_correlation_id=correlation_id,
        http_client=http_client,
    )
