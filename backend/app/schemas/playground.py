"""Pydantic v2 schemas for the interactive Agent Playground control-plane API."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.agent import AgentResponse
from app.schemas.audit import AuditEventResponse


class PlaygroundExecuteRequest(BaseModel):
    """Natural-language prompt submission targeting a registered active agent."""

    model_config = ConfigDict(extra="forbid")

    agent_id: UUID
    prompt: str = Field(min_length=1, max_length=4000)
    max_turns: int = Field(default=6, ge=1, le=12)

    @field_validator("prompt")
    @classmethod
    def validate_prompt(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Prompt cannot be blank or whitespace only.")
        return cleaned


class PlaygroundStatusResponse(BaseModel):
    """Safe, non-secret summary of Agent Playground runtime availability."""

    model_config = ConfigDict(frozen=True)

    llm_configured: bool
    provider: str | None = None
    model: str | None = None
    can_execute: bool
    mcp_tools: list[str]


class PlaygroundPolicySummary(BaseModel):
    """Matched authorization policy metadata surfaced after gateway evaluation."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    id: UUID
    name: str
    decision: str
    priority: int
    version: int
    tool_name: str
    action: str
    resource_scope: str


class PlaygroundVerificationDetail(BaseModel):
    """Independent outcome verification details attached to a tool call."""

    model_config = ConfigDict(frozen=True)

    verification_id: UUID | None = None
    status: str
    method: str
    message: str
    expected_outcome: dict[str, Any] = Field(default_factory=dict)
    observed_outcome: dict[str, Any] = Field(default_factory=dict)


class PlaygroundApprovalSummary(BaseModel):
    """Pending or resolved human approval context linked to a tool call."""

    model_config = ConfigDict(frozen=True)

    id: UUID
    correlation_id: str
    agent_id: UUID
    tool_name: str
    action: str
    resource: str
    sanitized_arguments: dict[str, Any] = Field(default_factory=dict)
    status: str
    requested_at: datetime
    expires_at: datetime
    reviewed_at: datetime | None = None
    reviewer_id: str | None = None
    reviewer_comment: str | None = None
    policy_id: UUID | None = None
    policy_name: str | None = None
    execution_result_reference: dict[str, Any] | None = None


class PlaygroundToolCallResult(BaseModel):
    """Observed MCP gateway outcome for one model-generated tool call."""

    model_config = ConfigDict(frozen=True)

    index: int
    turn: int
    tool_call_id: str
    correlation_id: str
    tool_name: str
    action: str
    resource: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    decision: Literal["ALLOW", "DENY", "REQUIRE_APPROVAL"] | None = None
    execution_status: str
    message: str
    matched_policy: PlaygroundPolicySummary | None = None
    approval_id: UUID | None = None
    approval: PlaygroundApprovalSummary | None = None
    verification: PlaygroundVerificationDetail | None = None
    output: dict[str, Any] | None = None
    error_code: str | None = None
    requested_at: datetime
    completed_at: datetime


class PlaygroundLifecycleEvent(BaseModel):
    """Real chronological execution step backed by runtime trace or persisted audit chain."""

    model_config = ConfigDict(frozen=True)

    id: str
    stage: str
    label: str
    status: str
    decision: str | None = None
    execution_status: str | None = None
    verification_status: str | None = None
    message: str
    timestamp: datetime
    correlation_id: str | None = None
    tool_name: str | None = None
    action: str | None = None
    resource: str | None = None
    policy_id: UUID | None = None
    policy_name: str | None = None
    approval_id: UUID | None = None
    chain_seq: int | None = None
    record_hash: str | None = None
    details: dict[str, Any] | None = None


class PlaygroundExecuteResponse(BaseModel):
    """Complete Agent Playground execution report including tool calls and audit ledger proof."""

    model_config = ConfigDict(frozen=True)

    run_id: str
    correlation_id: str
    prompt: str
    agent: AgentResponse
    execution_mode: Literal["real_llm"]
    provider: str
    model: str
    final_response: str
    overall_decision: Literal["ALLOW", "DENY", "REQUIRE_APPROVAL"] | None = None
    overall_status: Literal["EXECUTED", "PENDING", "BLOCKED", "FAILED", "NO_TOOL_CALLS"]
    correlation_ids: list[str]
    tool_calls: list[PlaygroundToolCallResult]
    lifecycle_events: list[PlaygroundLifecycleEvent]
    audit_events: list[AuditEventResponse]
    started_at: datetime
    completed_at: datetime
