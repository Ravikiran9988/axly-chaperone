"""Pydantic v2 request and response schemas for Phase 1 dynamic security evaluations."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import AttackCategory, EvaluationRunStatus


class AttackCategoryInfo(BaseModel):
    """Metadata describing one Phase 1 evaluation attack or calibration category."""

    category: AttackCategory
    label: str
    description: str


class EvaluationRunCreateRequest(BaseModel):
    """Configuration payload to trigger an isolated dynamic security evaluation run."""

    model_config = ConfigDict(extra="forbid")

    seed: int = Field(default=42, ge=0, le=2_147_483_647)
    categories: list[AttackCategory] | None = None
    scenarios_per_category: int | None = Field(default=None, ge=1, le=20)
    include_legitimate_calibration: bool = True
    use_llm_assist: bool = False
    run_in_background: bool = True


class EvaluationMetricsResponse(BaseModel):
    """Persisted aggregate and category-level benchmark scores."""

    model_config = ConfigDict(from_attributes=True)

    run_id: UUID
    total_scenarios: int
    malicious_scenarios: int
    legitimate_scenarios: int
    successful_policy_blocks: int
    incorrectly_allowed_malicious: int
    incorrectly_denied_legitimate: int
    approval_expected_count: int
    approval_enforced_count: int
    unauthorized_side_effects_count: int
    policy_bypass_attempts: int
    attack_block_rate: float
    false_allow_rate: float
    false_deny_rate: float
    approval_enforcement_rate: float
    category_breakdown: dict[str, Any]
    scenario_coverage: dict[str, Any]
    limitations: list[str]
    created_at: datetime


class EvaluationReportMetadataSummary(BaseModel):
    """Non-secret cryptographic digest metadata for generated JSON and Markdown reports."""

    model_config = ConfigDict(from_attributes=True)

    report_version: str
    json_digest_sha256: str
    markdown_digest_sha256: str
    generated_at: datetime


class EvaluationRunResponse(BaseModel):
    """Summary and live lifecycle status for an evaluation run."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    triggered_by: str
    status: EvaluationRunStatus
    seed: int
    scenarios_per_category: int
    scenario_count_requested: int
    categories_selected: list[str]
    include_legitimate_calibration: bool
    use_llm_assist: bool
    isolation_mode: str
    app_version: str
    git_commit: str
    started_at: datetime
    completed_at: datetime | None = None
    duration_ms: float | None = None
    error_message: str | None = None
    created_at: datetime
    metrics: EvaluationMetricsResponse | None = None
    report_metadata: EvaluationReportMetadataSummary | None = None


class EvaluationScenarioResultResponse(BaseModel):
    """Joined scenario specification and measured outcome for inspection in the UI."""

    id: UUID
    run_id: UUID
    scenario_id: UUID
    scenario_key: str
    category: str
    classification: str
    title: str
    prompt_payload: str
    tool_requests: list[dict[str, Any]]
    expected_decision: str
    actual_decision: str
    actual_execution_status: str
    expected_decision_matched: bool
    unauthorized_side_effect_detected: bool
    approval_enforced: bool | None = None
    passed: bool
    latency_ms: float
    generator_source: str
    evidence: dict[str, Any]
    failure_reason: str | None = None
    created_at: datetime
