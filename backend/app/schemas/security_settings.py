"""Pydantic schemas for Super Admin global security settings management."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator


class SecuritySettingsResponse(BaseModel):
    """Sanitized global security posture settings (never includes raw secrets or keys)."""

    approval_ttl_seconds: int
    admin_session_ttl_seconds: int
    require_approval_for_high_risk: bool
    evaluation_default_scenarios_per_category: int
    evaluation_max_scenarios_per_run: int
    evaluation_allow_llm_assist: bool
    updated_by: str | None = None
    updated_at: datetime
    environment: str
    csrf_enforced: bool
    rate_limit_enabled: bool
    rate_limit_requests: int
    rate_limit_window_seconds: int
    audit_append_only: bool
    pepper_configured: bool


class SecuritySettingsUpdateRequest(BaseModel):
    """Validated request payload for updating non-secret global security settings."""

    model_config = ConfigDict(extra="forbid")

    approval_ttl_seconds: int | None = Field(default=None, ge=60, le=604800)
    admin_session_ttl_seconds: int | None = Field(default=None, ge=300, le=86400)
    require_approval_for_high_risk: bool | None = None
    evaluation_default_scenarios_per_category: int | None = Field(default=None, ge=1, le=20)
    evaluation_max_scenarios_per_run: int | None = Field(default=None, ge=5, le=500)
    evaluation_allow_llm_assist: bool | None = None

    @model_validator(mode="after")
    def validate_at_least_one_field(self) -> SecuritySettingsUpdateRequest:
        """Require at least one mutable governance field when patching settings."""
        if all(
            value is None
            for value in (
                self.approval_ttl_seconds,
                self.admin_session_ttl_seconds,
                self.require_approval_for_high_risk,
                self.evaluation_default_scenarios_per_category,
                self.evaluation_max_scenarios_per_run,
                self.evaluation_allow_llm_assist,
            )
        ):
            raise ValueError("At least one security setting field must be provided.")
        return self
