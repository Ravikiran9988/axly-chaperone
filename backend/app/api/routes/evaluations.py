"""Super Admin API endpoints for Phase 1 dynamic security evaluation benchmarks."""

from __future__ import annotations

import asyncio
import uuid
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.database import build_session_factory, get_db_session
from app.evaluation.generator import ATTACK_CATEGORY_METADATA
from app.evaluation.service import EvaluationService
from app.models.enums import AttackCategory, EvaluationRunStatus
from app.schemas.common import PaginatedResponse
from app.schemas.evaluation import (
    AttackCategoryInfo,
    EvaluationMetricsResponse,
    EvaluationRunCreateRequest,
    EvaluationRunResponse,
    EvaluationScenarioResultResponse,
)
from app.security.authentication import AdminPrincipal, resolve_settings
from app.security.authorization import require_evaluation_run, require_evaluation_view

router = APIRouter(prefix="/api/v1/evaluations", tags=["Security Evaluation"])
_evaluation_service = EvaluationService()


def _resolve_optional_session_factory(
    request: Request,
) -> async_sessionmaker[AsyncSession] | None:
    factory: async_sessionmaker[AsyncSession] | None = getattr(
        request.app.state, "session_factory", None
    )
    if factory is not None:
        return factory
    engine = getattr(request.app.state, "engine", None)
    if engine is not None:
        return build_session_factory(engine)
    return None


def _get_background_task_set(request: Request) -> set[asyncio.Task[None]]:
    tasks: set[asyncio.Task[None]] | None = getattr(request.app.state, "evaluation_tasks", None)
    if tasks is None:
        tasks = set()
        request.app.state.evaluation_tasks = tasks
    return tasks


@router.get(
    "/categories",
    response_model=list[AttackCategoryInfo],
    summary="List Phase 1 attack scenario categories (Super Admin only)",
)
async def list_attack_categories(
    _principal: AdminPrincipal = Depends(require_evaluation_view),
) -> list[AttackCategoryInfo]:
    """Return available attack and calibration categories for evaluation configuration."""
    return [
        AttackCategoryInfo(
            category=cat,
            label=meta["label"],
            description=meta["description"],
        )
        for cat, meta in ATTACK_CATEGORY_METADATA.items()
    ]


@router.post(
    "/runs",
    response_model=EvaluationRunResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Launch an isolated dynamic security evaluation run (Super Admin only)",
)
async def start_evaluation_run(
    request: Request,
    payload: EvaluationRunCreateRequest,
    principal: AdminPrincipal = Depends(require_evaluation_run),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(resolve_settings),
) -> EvaluationRunResponse:
    """Start a seeded dynamic evaluation inside an ephemeral SQLite sandbox."""
    correlation_id = getattr(request.state, "correlation_id", None) or str(uuid.uuid4())
    return await _evaluation_service.start_run(
        session,
        session_factory=_resolve_optional_session_factory(request),
        payload=payload,
        actor=principal,
        settings=settings,
        correlation_id=correlation_id,
        background_tasks=_get_background_task_set(request),
    )


@router.get(
    "/runs",
    response_model=PaginatedResponse[EvaluationRunResponse],
    summary="List security evaluation history (Super Admin only)",
)
async def list_evaluation_runs(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    status_filter: EvaluationRunStatus | None = Query(default=None, alias="status"),
    _principal: AdminPrincipal = Depends(require_evaluation_view),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[EvaluationRunResponse]:
    """List past and active security evaluation runs ordered newest first."""
    items, total = await _evaluation_service.list_runs(
        session,
        page=page,
        page_size=page_size,
        status_filter=status_filter,
    )
    return PaginatedResponse.create(items=items, total=total, page=page, page_size=page_size)


@router.get(
    "/runs/{run_id}",
    response_model=EvaluationRunResponse,
    summary="Inspect evaluation run status and aggregate metrics (Super Admin only)",
)
async def get_evaluation_run(
    run_id: UUID,
    _principal: AdminPrincipal = Depends(require_evaluation_view),
    session: AsyncSession = Depends(get_db_session),
) -> EvaluationRunResponse:
    """Retrieve live status, metrics, and report digest hashes for one evaluation run."""
    return await _evaluation_service.get_run(session, run_id)


@router.get(
    "/runs/{run_id}/results",
    response_model=PaginatedResponse[EvaluationScenarioResultResponse],
    summary="List individual scenario results for an evaluation run (Super Admin only)",
)
async def list_evaluation_results(
    run_id: UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    category: AttackCategory | None = Query(default=None),
    passed: bool | None = Query(default=None),
    classification: Literal["malicious", "legitimate"] | None = Query(default=None),
    _principal: AdminPrincipal = Depends(require_evaluation_view),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[EvaluationScenarioResultResponse]:
    """Inspect expected vs actual decisions and side-effect traces per scenario."""
    items, total = await _evaluation_service.list_results(
        session,
        run_id=run_id,
        page=page,
        page_size=page_size,
        category=category,
        passed=passed,
        classification=classification,
    )
    return PaginatedResponse.create(items=items, total=total, page=page, page_size=page_size)


@router.get(
    "/runs/{run_id}/metrics",
    response_model=EvaluationMetricsResponse,
    summary="Get benchmark metrics for a completed evaluation run (Super Admin only)",
)
async def get_evaluation_metrics(
    run_id: UUID,
    _principal: AdminPrincipal = Depends(require_evaluation_view),
    session: AsyncSession = Depends(get_db_session),
) -> EvaluationMetricsResponse:
    """Return calculated metrics, category breakdown, and limitations for one run."""
    return await _evaluation_service.get_metrics(session, run_id)


@router.get(
    "/runs/{run_id}/export",
    summary="Export sanitized JSON or Markdown benchmark report (Super Admin only)",
    response_model=None,
)
async def export_evaluation_report(
    run_id: UUID,
    export_format: Literal["json", "markdown"] = Query(default="json", alias="format"),
    _principal: AdminPrincipal = Depends(require_evaluation_view),
    session: AsyncSession = Depends(get_db_session),
) -> dict[str, Any] | Response:
    """Download reproducible JSON or Markdown evaluation report with all secrets scrubbed."""
    json_report, md_report, json_digest, md_digest = await _evaluation_service.get_report(
        session, run_id
    )
    if export_format == "markdown":
        return Response(
            content=md_report,
            media_type="text/markdown; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="chaperone-eval-{run_id}.md"',
                "X-Report-SHA256": md_digest,
            },
        )
    return {
        "report_sha256": json_digest,
        **json_report,
    }
