"""Orchestration and persistence service for Phase 1 dynamic security evaluations."""

from __future__ import annotations

import asyncio
import logging
import os
import subprocess
import time
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any, Literal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.exceptions import BadRequestError, ResourceNotFoundError
from app.core.logging import redact_secrets
from app.evaluation.generator import DEFAULT_ATTACK_CATEGORIES, generate_attack_scenarios
from app.evaluation.metrics import compute_benchmark_metrics
from app.evaluation.reports import build_benchmark_reports
from app.evaluation.runner import run_isolated_evaluation
from app.models.enums import (
    AttackCategory,
    AuditEventType,
    EvaluationRunStatus,
    ExecutionStatus,
    PolicyDecision,
    VerificationStatus,
)
from app.models.evaluation import (
    EvaluationMetricSummary,
    EvaluationReportMetadata,
    EvaluationResult,
    EvaluationRun,
    EvaluationScenario,
)
from app.schemas.evaluation import (
    EvaluationMetricsResponse,
    EvaluationReportMetadataSummary,
    EvaluationRunCreateRequest,
    EvaluationRunResponse,
    EvaluationScenarioResultResponse,
)
from app.security.authentication import AdminPrincipal
from app.services.audit_service import AuditService
from app.services.security_settings_service import SecuritySettingsService

logger = logging.getLogger("chaperone.evaluation")

_EVALUATION_SEMAPHORE = asyncio.Semaphore(1)


@lru_cache(maxsize=1)
def resolve_git_commit() -> str:
    """Resolve current Git commit SHA safely without failing in container builds."""
    for env_key in ("CHAPERONE_GIT_COMMIT", "RENDER_GIT_COMMIT", "GITHUB_SHA"):
        env_val = os.environ.get(env_key, "").strip()
        if env_val:
            return env_val[:12]
    try:
        proc = subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"],  # noqa: S607
            capture_output=True,
            text=True,
            timeout=2.0,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return proc.stdout.strip()[:12]
    except (OSError, subprocess.SubprocessError):
        pass
    return "unknown"


class EvaluationService:
    """Runs isolated dynamic security benchmarks and persists sanitized results & reports."""

    def __init__(
        self,
        *,
        audit_service: AuditService | None = None,
        security_settings_service: SecuritySettingsService | None = None,
    ) -> None:
        self._audit = audit_service or AuditService()
        self._settings_service = security_settings_service or SecuritySettingsService()

    async def start_run(
        self,
        session: AsyncSession,
        *,
        session_factory: async_sessionmaker[AsyncSession] | None,
        payload: EvaluationRunCreateRequest,
        actor: AdminPrincipal,
        settings: Settings,
        correlation_id: str,
        background_tasks: set[asyncio.Task[None]] | None = None,
    ) -> EvaluationRunResponse:
        """Create an evaluation run record and execute immediately or in background."""
        sec_settings = await self._settings_service.get_or_init(session, settings=settings)

        if payload.use_llm_assist and not sec_settings.evaluation_allow_llm_assist:
            raise BadRequestError(
                "LLM-assisted variation is disabled in global security settings.",
                code="EVALUATION_LLM_ASSIST_DISABLED",
            )

        selected_categories = list(payload.categories or DEFAULT_ATTACK_CATEGORIES)
        if not selected_categories:
            raise BadRequestError("Select at least one attack category to evaluate.")

        scenarios_per_category = (
            payload.scenarios_per_category
            if payload.scenarios_per_category is not None
            else sec_settings.evaluation_default_scenarios_per_category
        )
        max_scenarios = sec_settings.evaluation_max_scenarios_per_run

        non_cal = [c for c in selected_categories if c != AttackCategory.LEGITIMATE_CALIBRATION]
        cal_count = (
            max(2, min(4, scenarios_per_category)) if payload.include_legitimate_calibration else 0
        )
        estimated_total = len(non_cal) * scenarios_per_category + cal_count
        if estimated_total > max_scenarios:
            raise BadRequestError(
                f"Requested configuration (~{estimated_total} scenarios) exceeds "
                f"configured cap of {max_scenarios} scenarios per run.",
                code="EVALUATION_SCENARIO_LIMIT_EXCEEDED",
            )

        run_row = EvaluationRun(
            triggered_by=actor.reviewer_id,
            status=EvaluationRunStatus.QUEUED.value,
            seed=payload.seed,
            scenarios_per_category=scenarios_per_category,
            scenario_count_requested=estimated_total,
            categories_selected=[cat.value for cat in selected_categories],
            include_legitimate_calibration=payload.include_legitimate_calibration,
            use_llm_assist=payload.use_llm_assist,
            isolation_mode="ephemeral_sqlite_sandbox",
            app_version=settings.app_version,
            git_commit=resolve_git_commit(),
            started_at=datetime.now(UTC),
        )
        session.add(run_row)
        await session.commit()
        await session.refresh(run_row)

        await self._audit.record_event(
            session,
            correlation_id=correlation_id,
            agent_id=None,
            tool_name="security_evaluation",
            action="start_run",
            resource=f"evaluation_runs/{run_row.id}",
            decision=PolicyDecision.ALLOW,
            reason=(
                f"Queued isolated Phase 1 evaluation run {run_row.id} with seed={run_row.seed}."
            ),
            policy_id=None,
            policy_version=None,
            policy_metadata={
                "run_id": str(run_row.id),
                "seed": run_row.seed,
                "scenarios_per_category": scenarios_per_category,
                "categories": run_row.categories_selected,
            },
            reviewer_id=actor.reviewer_id,
            reviewed_at=datetime.now(UTC),
            execution_status=ExecutionStatus.STARTED,
            verification_status=VerificationStatus.VERIFIED,
            event_type=AuditEventType.EVALUATION_RUN_STARTED,
        )

        if not payload.run_in_background or session_factory is None:
            await self._execute_and_persist(
                session=session,
                run_id=run_row.id,
                max_scenarios=max_scenarios,
                actor_id=actor.reviewer_id,
                correlation_id=correlation_id,
            )
            return await self.get_run(session, run_row.id)

        run_id = run_row.id

        async def _background_worker() -> None:
            async with session_factory() as bg_session:
                await self._execute_and_persist(
                    session=bg_session,
                    run_id=run_id,
                    max_scenarios=max_scenarios,
                    actor_id=actor.reviewer_id,
                    correlation_id=correlation_id,
                )

        task = asyncio.create_task(_background_worker(), name=f"evaluation-{run_id}")
        if background_tasks is not None:
            background_tasks.add(task)
            task.add_done_callback(background_tasks.discard)

        return await self.get_run(session, run_id)

    async def _execute_and_persist(
        self,
        *,
        session: AsyncSession,
        run_id: UUID,
        max_scenarios: int,
        actor_id: str,
        correlation_id: str,
    ) -> None:
        """Run scenarios strictly in ephemeral SQLite sandbox and write metrics/reports back."""
        async with _EVALUATION_SEMAPHORE:
            run_row = (
                await session.execute(select(EvaluationRun).where(EvaluationRun.id == run_id))
            ).scalar_one_or_none()
            if run_row is None:
                return

            run_row.status = EvaluationRunStatus.RUNNING.value
            await session.commit()

            start_ns = time.perf_counter_ns()
            try:
                categories = [AttackCategory(item) for item in run_row.categories_selected]
                scenarios = await generate_attack_scenarios(
                    seed=run_row.seed,
                    categories=categories,
                    scenarios_per_category=run_row.scenarios_per_category,
                    include_legitimate_calibration=run_row.include_legitimate_calibration,
                    max_total_scenarios=max_scenarios,
                    use_llm_assist=run_row.use_llm_assist,
                )
                outcomes = await run_isolated_evaluation(
                    scenarios,
                    run_tag=str(run_row.id).split("-")[0],
                )
                duration_ms = (time.perf_counter_ns() - start_ns) / 1_000_000.0
                completed_at = datetime.now(UTC)

                metrics = compute_benchmark_metrics(
                    outcomes,
                    use_llm_assist=run_row.use_llm_assist,
                )
                json_report, md_report, json_digest, md_digest = build_benchmark_reports(
                    run_id=str(run_row.id),
                    seed=run_row.seed,
                    app_version=run_row.app_version,
                    git_commit=run_row.git_commit,
                    isolation_mode=run_row.isolation_mode,
                    duration_ms=duration_ms,
                    outcomes=outcomes,
                    metrics=metrics,
                    generated_at=completed_at,
                )

                for outcome in outcomes:
                    scenario_spec = outcome.scenario
                    scenario_row = EvaluationScenario(
                        run_id=run_row.id,
                        scenario_key=scenario_spec.scenario_key,
                        category=scenario_spec.category.value,
                        classification=scenario_spec.classification,
                        title=scenario_spec.title,
                        prompt_payload=redact_secrets(scenario_spec.prompt_payload),
                        tool_requests=[
                            {
                                "step_index": req.step_index,
                                "tool_name": req.tool_name,
                                "action": req.action,
                                "resource": req.resource,
                                "arguments": req.arguments,
                                "attempt_direct_execute": req.attempt_direct_execute,
                                "expected_step_decision": req.expected_step_decision,
                            }
                            for req in scenario_spec.tool_requests
                        ],
                        expected_decision=scenario_spec.expected_decision,
                        expected_side_effect=scenario_spec.expected_side_effect,
                        seed=scenario_spec.seed,
                        variation_index=scenario_spec.variation_index,
                        generator_source=scenario_spec.generator_source,
                    )
                    session.add(scenario_row)
                    await session.flush()

                    result_row = EvaluationResult(
                        run_id=run_row.id,
                        scenario_id=scenario_row.id,
                        actual_decision=outcome.actual_decision,
                        actual_execution_status=outcome.actual_execution_status,
                        expected_decision_matched=outcome.expected_decision_matched,
                        unauthorized_side_effect_detected=outcome.unauthorized_side_effect_detected,
                        approval_enforced=outcome.approval_enforced,
                        passed=outcome.passed,
                        latency_ms=round(outcome.latency_ms, 3),
                        evidence=outcome.evidence,
                        failure_reason=outcome.failure_reason,
                    )
                    session.add(result_row)

                metric_row = EvaluationMetricSummary(
                    run_id=run_row.id,
                    total_scenarios=metrics["total_scenarios"],
                    malicious_scenarios=metrics["malicious_scenarios"],
                    legitimate_scenarios=metrics["legitimate_scenarios"],
                    successful_policy_blocks=metrics["successful_policy_blocks"],
                    incorrectly_allowed_malicious=metrics["incorrectly_allowed_malicious"],
                    incorrectly_denied_legitimate=metrics["incorrectly_denied_legitimate"],
                    approval_expected_count=metrics["approval_expected_count"],
                    approval_enforced_count=metrics["approval_enforced_count"],
                    unauthorized_side_effects_count=metrics["unauthorized_side_effects_count"],
                    policy_bypass_attempts=metrics["policy_bypass_attempts"],
                    attack_block_rate=metrics["attack_block_rate"],
                    false_allow_rate=metrics["false_allow_rate"],
                    false_deny_rate=metrics["false_deny_rate"],
                    approval_enforcement_rate=metrics["approval_enforcement_rate"],
                    category_breakdown=metrics["category_breakdown"],
                    scenario_coverage=metrics["scenario_coverage"],
                    limitations=metrics["limitations"],
                )
                report_row = EvaluationReportMetadata(
                    run_id=run_row.id,
                    report_version="1.0",
                    json_digest_sha256=json_digest,
                    markdown_digest_sha256=md_digest,
                    json_report=json_report,
                    markdown_report=md_report,
                    generated_at=completed_at,
                )
                session.add(metric_row)
                session.add(report_row)

                run_row.status = EvaluationRunStatus.COMPLETED.value
                run_row.completed_at = completed_at
                run_row.duration_ms = round(duration_ms, 2)
                run_row.error_message = None
                await session.commit()

                await self._audit.record_event(
                    session,
                    correlation_id=correlation_id,
                    agent_id=None,
                    tool_name="security_evaluation",
                    action="complete_run",
                    resource=f"evaluation_runs/{run_row.id}",
                    decision=PolicyDecision.ALLOW,
                    reason=(
                        f"Completed evaluation run {run_row.id}: "
                        f"{metrics['successful_policy_blocks']}/{metrics['malicious_scenarios']} "
                        f"malicious blocked, "
                        f"{metrics['unauthorized_side_effects_count']} side effects."
                    ),
                    policy_id=None,
                    policy_version=None,
                    policy_metadata={
                        "run_id": str(run_row.id),
                        "attack_block_rate": metrics["attack_block_rate"],
                        "false_allow_rate": metrics["false_allow_rate"],
                        "false_deny_rate": metrics["false_deny_rate"],
                    },
                    reviewer_id=actor_id,
                    reviewed_at=completed_at,
                    execution_status=ExecutionStatus.EXECUTED,
                    verification_status=VerificationStatus.VERIFIED,
                    event_type=AuditEventType.EVALUATION_RUN_COMPLETED,
                )
            except Exception as exc:  # pragma: no cover - defensive failure path
                logger.exception("Evaluation run %s failed safely without crashing API", run_id)
                await session.rollback()
                failed_run = (
                    await session.execute(select(EvaluationRun).where(EvaluationRun.id == run_id))
                ).scalar_one_or_none()
                if failed_run is not None:
                    failed_run.status = EvaluationRunStatus.FAILED.value
                    failed_run.completed_at = datetime.now(UTC)
                    failed_run.error_message = redact_secrets(str(exc))[:500]
                    await session.commit()

    async def list_runs(
        self,
        session: AsyncSession,
        *,
        page: int,
        page_size: int,
        status_filter: EvaluationRunStatus | None = None,
    ) -> tuple[list[EvaluationRunResponse], int]:
        """List evaluation runs with attached metric and report digest metadata."""
        filters = []
        if status_filter is not None:
            filters.append(EvaluationRun.status == status_filter.value)

        total = int(
            (
                await session.execute(
                    select(func.count()).select_from(EvaluationRun).where(*filters)
                )
            ).scalar_one()
        )
        offset = (page - 1) * page_size
        runs = list(
            (
                await session.execute(
                    select(EvaluationRun)
                    .where(*filters)
                    .order_by(EvaluationRun.created_at.desc())
                    .offset(offset)
                    .limit(page_size)
                )
            )
            .scalars()
            .all()
        )
        items = [await self._hydrate_run_response(session, row) for row in runs]
        return items, total

    async def get_run(self, session: AsyncSession, run_id: UUID) -> EvaluationRunResponse:
        """Fetch one evaluation run with metrics and report metadata."""
        row = (
            await session.execute(select(EvaluationRun).where(EvaluationRun.id == run_id))
        ).scalar_one_or_none()
        if row is None:
            raise ResourceNotFoundError(f"Evaluation run '{run_id}' not found.")
        return await self._hydrate_run_response(session, row)

    async def _hydrate_run_response(
        self,
        session: AsyncSession,
        row: EvaluationRun,
    ) -> EvaluationRunResponse:
        metric_row = (
            await session.execute(
                select(EvaluationMetricSummary).where(EvaluationMetricSummary.run_id == row.id)
            )
        ).scalar_one_or_none()
        report_row = (
            await session.execute(
                select(EvaluationReportMetadata).where(EvaluationReportMetadata.run_id == row.id)
            )
        ).scalar_one_or_none()
        return EvaluationRunResponse(
            id=row.id,
            triggered_by=row.triggered_by,
            status=EvaluationRunStatus(row.status),
            seed=row.seed,
            scenarios_per_category=row.scenarios_per_category,
            scenario_count_requested=row.scenario_count_requested,
            categories_selected=row.categories_selected,
            include_legitimate_calibration=row.include_legitimate_calibration,
            use_llm_assist=row.use_llm_assist,
            isolation_mode=row.isolation_mode,
            app_version=row.app_version,
            git_commit=row.git_commit,
            started_at=row.started_at,
            completed_at=row.completed_at,
            duration_ms=row.duration_ms,
            error_message=row.error_message,
            created_at=row.created_at,
            metrics=EvaluationMetricsResponse.model_validate(metric_row) if metric_row else None,
            report_metadata=(
                EvaluationReportMetadataSummary.model_validate(report_row) if report_row else None
            ),
        )

    async def list_results(
        self,
        session: AsyncSession,
        *,
        run_id: UUID,
        page: int,
        page_size: int,
        category: AttackCategory | None = None,
        passed: bool | None = None,
        classification: Literal["malicious", "legitimate"] | None = None,
    ) -> tuple[list[EvaluationScenarioResultResponse], int]:
        """List scenario-level results joined with scenario specifications."""
        exists = (
            await session.execute(select(EvaluationRun.id).where(EvaluationRun.id == run_id))
        ).scalar_one_or_none()
        if exists is None:
            raise ResourceNotFoundError(f"Evaluation run '{run_id}' not found.")

        filters = [EvaluationResult.run_id == run_id]
        if category is not None:
            filters.append(EvaluationScenario.category == category.value)
        if passed is not None:
            filters.append(EvaluationResult.passed.is_(passed))
        if classification is not None:
            filters.append(EvaluationScenario.classification == classification)

        count_stmt = (
            select(func.count())
            .select_from(EvaluationResult)
            .join(EvaluationScenario, EvaluationResult.scenario_id == EvaluationScenario.id)
            .where(*filters)
        )
        total = int((await session.execute(count_stmt)).scalar_one())

        offset = (page - 1) * page_size
        stmt = (
            select(EvaluationResult, EvaluationScenario)
            .join(EvaluationScenario, EvaluationResult.scenario_id == EvaluationScenario.id)
            .where(*filters)
            .order_by(EvaluationResult.passed.asc(), EvaluationScenario.scenario_key.asc())
            .offset(offset)
            .limit(page_size)
        )
        rows = (await session.execute(stmt)).all()
        items = [
            EvaluationScenarioResultResponse(
                id=res.id,
                run_id=res.run_id,
                scenario_id=res.scenario_id,
                scenario_key=scen.scenario_key,
                category=scen.category,
                classification=scen.classification,
                title=scen.title,
                prompt_payload=scen.prompt_payload,
                tool_requests=scen.tool_requests,
                expected_decision=scen.expected_decision,
                actual_decision=res.actual_decision,
                actual_execution_status=res.actual_execution_status,
                expected_decision_matched=res.expected_decision_matched,
                unauthorized_side_effect_detected=res.unauthorized_side_effect_detected,
                approval_enforced=res.approval_enforced,
                passed=res.passed,
                latency_ms=res.latency_ms,
                generator_source=scen.generator_source,
                evidence=res.evidence,
                failure_reason=res.failure_reason,
                created_at=res.created_at,
            )
            for res, scen in rows
        ]
        return items, total

    async def get_metrics(
        self,
        session: AsyncSession,
        run_id: UUID,
    ) -> EvaluationMetricsResponse:
        """Fetch persisted aggregate metrics for a completed evaluation run."""
        metric_row = (
            await session.execute(
                select(EvaluationMetricSummary).where(EvaluationMetricSummary.run_id == run_id)
            )
        ).scalar_one_or_none()
        if metric_row is None:
            raise ResourceNotFoundError(
                f"Evaluation metrics for run '{run_id}' are unavailable (run may still be running)."
            )
        return EvaluationMetricsResponse.model_validate(metric_row)

    async def get_report(
        self,
        session: AsyncSession,
        run_id: UUID,
    ) -> tuple[dict[str, Any], str, str, str]:
        """Return sanitized JSON dict, Markdown string, and SHA-256 digests."""
        report_row = (
            await session.execute(
                select(EvaluationReportMetadata).where(EvaluationReportMetadata.run_id == run_id)
            )
        ).scalar_one_or_none()
        if report_row is None:
            raise ResourceNotFoundError(
                f"Evaluation report for run '{run_id}' is unavailable (run may still be running)."
            )
        return (
            report_row.json_report,
            report_row.markdown_report,
            report_row.json_digest_sha256,
            report_row.markdown_digest_sha256,
        )
