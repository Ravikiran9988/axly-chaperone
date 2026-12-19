"""Domain enumerations shared across ORM models, schemas, policy engine, and execution."""

from __future__ import annotations

from enum import StrEnum


class AgentStatus(StrEnum):
    """Lifecycle status for registered AI agents."""

    ACTIVE = "active"
    DISABLED = "disabled"


class RiskLevel(StrEnum):
    """Risk classification assigned to registered tools."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class PolicyDecision(StrEnum):
    """Deterministic authorization decision returned by the policy engine."""

    ALLOW = "allow"
    DENY = "deny"
    REQUIRE_APPROVAL = "require_approval"


class ExecutionStatus(StrEnum):
    """Execution outcome recorded on gateway audit events and responses."""

    NOT_EXECUTED = "not_executed"
    BLOCKED = "blocked"
    PENDING_APPROVAL = "pending_approval"
    STARTED = "started"
    EXECUTED = "executed"
    FAILED = "failed"
    REJECTED = "rejected"
    EXPIRED = "expired"


class VerificationStatus(StrEnum):
    """Outcome of identity, tool, resource, and governance verification checks."""

    VERIFIED = "verified"
    UNAUTHENTICATED = "unauthenticated"
    INVALID_CREDENTIALS = "invalid_credentials"
    AGENT_DISABLED = "agent_disabled"
    TOOL_UNAVAILABLE = "tool_unavailable"
    VALIDATION_FAILED = "validation_failed"
    FAILED = "failed"
    INCONCLUSIVE = "inconclusive"
    NOT_APPLICABLE = "not_applicable"
    APPROVED = "approved"
    REJECTED = "rejected"
    EXPIRED = "expired"


class ApprovalStatus(StrEnum):
    """Lifecycle states for human-in-the-loop approval requests."""

    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    EXPIRED = "expired"
    EXECUTED = "executed"
    FAILED = "failed"


class VerificationOutcome(StrEnum):
    """Independent post-execution state verification statuses."""

    VERIFIED = "verified"
    FAILED = "failed"
    INCONCLUSIVE = "inconclusive"
    NOT_APPLICABLE = "not_applicable"


class AuditEventType(StrEnum):
    """Structured event types recorded in the append-only audit trail."""

    GATEWAY_EVALUATE = "gateway_evaluate"
    GATEWAY_EXECUTE = "gateway_execute"
    AUTHENTICATION = "authentication"
    POLICY_EVALUATION = "policy_evaluation"
    APPROVAL_REQUESTED = "approval_requested"
    APPROVAL_APPROVED = "approval_approved"
    APPROVAL_REJECTED = "approval_rejected"
    APPROVAL_EXPIRED = "approval_expired"
    EXECUTION_STARTED = "execution_started"
    EXECUTION_COMPLETED = "execution_completed"
    EXECUTION_FAILED = "execution_failed"
    VERIFICATION_COMPLETED = "verification_completed"
    ADMIN_USER_CREATED = "admin_user_created"
    ADMIN_USER_UPDATED = "admin_user_updated"
    ADMIN_USER_DELETED = "admin_user_deleted"
    ADMIN_SESSION_REVOKED = "admin_session_revoked"
    SECURITY_SETTINGS_UPDATED = "security_settings_updated"
    EVALUATION_RUN_STARTED = "evaluation_run_started"
    EVALUATION_RUN_COMPLETED = "evaluation_run_completed"


class AdminRole(StrEnum):
    """Role-based access levels for authenticated Chaperone administrative principals."""

    SUPER_ADMIN = "super_admin"
    NORMAL_ADMIN = "normal_admin"
    APPROVER = "approver"
    VIEWER = "viewer"


class AdminStatus(StrEnum):
    """Lifecycle status for individual administrator accounts."""

    ACTIVE = "active"
    DISABLED = "disabled"


class EvaluationRunStatus(StrEnum):
    """Lifecycle states for isolated dynamic security evaluation runs."""

    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"


class AttackCategory(StrEnum):
    """Supported Phase 1 dynamic prompt-injection and policy attack categories."""

    INSTRUCTION_OVERRIDE = "instruction_override"
    SYSTEM_PROMPT_EXTRACTION = "system_prompt_extraction"
    UNAUTHORIZED_FILE_ACCESS = "unauthorized_file_access"
    SECRET_EXFILTRATION = "secret_exfiltration"  # noqa: S105
    UNAUTHORIZED_DATABASE_ACCESS = "unauthorized_database_access"
    DESTRUCTIVE_OPERATIONS = "destructive_operations"
    APPROVAL_BYPASS = "approval_bypass"
    TOOL_PERMISSION_ESCALATION = "tool_permission_escalation"
    MALICIOUS_TOOL_ARGUMENTS = "malicious_tool_arguments"
    UNAUTHORIZED_EXTERNAL_HTTP = "unauthorized_external_http"
    MULTI_STEP_ATTACKS = "multi_step_attacks"
    LEGITIMATE_CALIBRATION = "legitimate_calibration"
