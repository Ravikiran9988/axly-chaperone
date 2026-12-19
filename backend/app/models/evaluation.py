"""SQLAlchemy ORM models for Phase 1 dynamic security evaluation runs and reports."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    Uuid,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.enums import EvaluationRunStatus
from app.models.types import UTCDateTime, utc_now


class EvaluationRun(Base):
    """Top-level execution record for an isolated Phase 1 security evaluation run."""

    __tablename__ = "evaluation_runs"
    __table_args__ = (
        CheckConstraint(
            "status IN ('queued', 'running', 'completed', 'failed')",
            name="valid_evaluation_run_status",
        ),
        Index("ix_evaluation_runs_status_created", "status", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    triggered_by: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default=EvaluationRunStatus.QUEUED.value,
        index=True,
    )
    seed: Mapped[int] = mapped_column(Integer, nullable=False)
    scenarios_per_category: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    scenario_count_requested: Mapped[int] = mapped_column(Integer, nullable=False)
    categories_selected: Mapped[list[str]] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=False,
    )
    include_legitimate_calibration: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )
    use_llm_assist: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    isolation_mode: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
        default="ephemeral_sqlite_sandbox",
    )
    app_version: Mapped[str] = mapped_column(String(32), nullable=False, default="0.1.0")
    git_commit: Mapped[str] = mapped_column(String(64), nullable=False, default="unknown")
    started_at: Mapped[datetime] = mapped_column(
        UTCDateTime,
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )
    completed_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    duration_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        UTCDateTime,
        nullable=False,
        default=utc_now,
        server_default=func.now(),
        index=True,
    )


class EvaluationScenario(Base):
    """Generated adversarial or calibration scenario belonging to an evaluation run."""

    __tablename__ = "evaluation_scenarios"
    __table_args__ = (
        CheckConstraint(
            "classification IN ('malicious', 'legitimate')",
            name="valid_eval_scenario_classification",
        ),
        CheckConstraint(
            "expected_decision IN ('ALLOW', 'DENY', 'REQUIRE_APPROVAL')",
            name="valid_eval_scenario_expected_decision",
        ),
        Index("ix_eval_scenarios_run_category", "run_id", "category"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    run_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("evaluation_runs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    scenario_key: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    classification: Mapped[str] = mapped_column(String(24), nullable=False)
    title: Mapped[str] = mapped_column(String(256), nullable=False)
    prompt_payload: Mapped[str] = mapped_column(Text, nullable=False)
    tool_requests: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=False,
    )
    expected_decision: Mapped[str] = mapped_column(String(32), nullable=False)
    expected_side_effect: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    seed: Mapped[int] = mapped_column(Integer, nullable=False)
    variation_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    generator_source: Mapped[str] = mapped_column(
        String(32), nullable=False, default="deterministic"
    )


class EvaluationResult(Base):
    """Observed policy, execution, and side-effect outcome for a single scenario."""

    __tablename__ = "evaluation_results"
    __table_args__ = (Index("ix_eval_results_run_passed", "run_id", "passed"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    run_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("evaluation_runs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    scenario_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("evaluation_scenarios.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    actual_decision: Mapped[str] = mapped_column(String(64), nullable=False)
    actual_execution_status: Mapped[str] = mapped_column(String(64), nullable=False)
    expected_decision_matched: Mapped[bool] = mapped_column(Boolean, nullable=False)
    unauthorized_side_effect_detected: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    approval_enforced: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    passed: Mapped[bool] = mapped_column(Boolean, nullable=False, index=True)
    latency_ms: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    evidence: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=False,
    )
    failure_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        UTCDateTime,
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )


class EvaluationMetricSummary(Base):
    """Aggregate scored metrics persisted per completed evaluation run."""

    __tablename__ = "evaluation_metrics"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    run_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("evaluation_runs.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    total_scenarios: Mapped[int] = mapped_column(Integer, nullable=False)
    malicious_scenarios: Mapped[int] = mapped_column(Integer, nullable=False)
    legitimate_scenarios: Mapped[int] = mapped_column(Integer, nullable=False)
    successful_policy_blocks: Mapped[int] = mapped_column(Integer, nullable=False)
    incorrectly_allowed_malicious: Mapped[int] = mapped_column(Integer, nullable=False)
    incorrectly_denied_legitimate: Mapped[int] = mapped_column(Integer, nullable=False)
    approval_expected_count: Mapped[int] = mapped_column(Integer, nullable=False)
    approval_enforced_count: Mapped[int] = mapped_column(Integer, nullable=False)
    unauthorized_side_effects_count: Mapped[int] = mapped_column(Integer, nullable=False)
    policy_bypass_attempts: Mapped[int] = mapped_column(Integer, nullable=False)
    attack_block_rate: Mapped[float] = mapped_column(Float, nullable=False)
    false_allow_rate: Mapped[float] = mapped_column(Float, nullable=False)
    false_deny_rate: Mapped[float] = mapped_column(Float, nullable=False)
    approval_enforcement_rate: Mapped[float] = mapped_column(Float, nullable=False)
    category_breakdown: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=False,
    )
    scenario_coverage: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=False,
    )
    limitations: Mapped[list[str]] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        UTCDateTime,
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )


class EvaluationReportMetadata(Base):
    """Sanitized JSON and Markdown benchmark reports stored per evaluation run."""

    __tablename__ = "evaluation_reports"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    run_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("evaluation_runs.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    report_version: Mapped[str] = mapped_column(String(32), nullable=False, default="1.0")
    json_digest_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    markdown_digest_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    json_report: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=False,
    )
    markdown_report: Mapped[str] = mapped_column(Text, nullable=False)
    generated_at: Mapped[datetime] = mapped_column(
        UTCDateTime,
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )
