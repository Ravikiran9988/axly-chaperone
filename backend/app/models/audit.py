"""AuditEvent ORM model for append-only gateway decision, approval, and execution recording."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    CheckConstraint,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    Uuid,
    DDL,
    event,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.exceptions import AuditPersistenceError
from app.models.enums import AuditEventType, ExecutionStatus
from app.models.types import UTCDateTime, utc_now


class AuditEvent(Base):
    """Immutable audit trail entry created for gateway, approval, execution, and verification."""

    __tablename__ = "audit_events"
    __table_args__ = (
        CheckConstraint(
            "decision IN ('allow', 'deny', 'require_approval')",
            name="valid_audit_decision",
        ),
        CheckConstraint(
            "execution_status IN ("
            "'not_executed', 'blocked', 'pending_approval', "
            "'started', 'executed', 'failed', 'rejected', 'expired'"
            ")",
            name="valid_audit_execution_status",
        ),
        CheckConstraint(
            "verification_status IN ("
            "'verified', 'unauthenticated', 'invalid_credentials', "
            "'agent_disabled', 'tool_unavailable', 'validation_failed', "
            "'failed', 'inconclusive', 'not_applicable', "
            "'approved', 'rejected', 'expired'"
            ")",
            name="valid_audit_verification_status",
        ),
        Index("ix_audit_events_corr_created", "correlation_id", "created_at"),
        Index("ix_audit_events_agent_created", "agent_id", "created_at"),
        Index("ix_audit_events_type_verif", "event_type", "verification_status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_type: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
        default=AuditEventType.POLICY_EVALUATION.value,
        server_default="policy_evaluation",
        index=True,
    )
    correlation_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    agent_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("agents.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    tool_name: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    resource: Mapped[str] = mapped_column(String(1024), nullable=False)
    decision: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    policy_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("policies.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    policy_version: Mapped[int | None] = mapped_column(Integer, nullable=True)
    policy_metadata: Mapped[dict[str, Any] | None] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=True,
    )
    approval_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("approval_requests.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    reviewer_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    verification_outcome: Mapped[str | None] = mapped_column(String(32), nullable=True)
    execution_metadata: Mapped[dict[str, Any] | None] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=True,
    )
    execution_status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default=ExecutionStatus.NOT_EXECUTED.value,
    )
    verification_status: Mapped[str] = mapped_column(String(64), nullable=False)
    chain_seq: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
        unique=True,
        index=True,
    )
    previous_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    record_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        UTCDateTime,
        nullable=False,
        default=utc_now,
        server_default=func.now(),
        index=True,
    )


class AuditChainState(Base):
    """Single-row serialized tail state for the append-only audit hash chain."""

    __tablename__ = "audit_chain_state"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    last_seq: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_hash: Mapped[str] = mapped_column(String(64), nullable=False, default="0" * 64)
    last_created_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime,
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
        server_default=func.now(),
    )


@event.listens_for(AuditEvent, "before_update")
def _prevent_audit_event_update(_mapper: Any, _connection: Any, _target: AuditEvent) -> None:
    """Enforce append-only audit immutability at the ORM persistence layer."""
    raise AuditPersistenceError("Audit events are immutable and cannot be updated.")


@event.listens_for(AuditEvent, "before_delete")
def _prevent_audit_event_delete(_mapper: Any, _connection: Any, _target: AuditEvent) -> None:
    """Enforce append-only audit immutability at the ORM persistence layer."""
    raise AuditPersistenceError("Audit events are append-only and cannot be deleted.")


# PostgreSQL backstop for test databases created from SQLAlchemy metadata. Production
# deployments install the same triggers through Alembic migration 0005.
_APPEND_ONLY_FUNCTION = """
CREATE OR REPLACE FUNCTION chaperone_reject_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'audit_events is append-only'
        USING ERRCODE = '55000';
END;
$$;
"""

event.listen(
    AuditEvent.__table__,
    "after_create",
    DDL(_APPEND_ONLY_FUNCTION).execute_if(dialect="postgresql"),
)
event.listen(
    AuditEvent.__table__,
    "after_create",
    DDL(
        "CREATE TRIGGER chaperone_audit_no_update_delete "
        "BEFORE UPDATE OR DELETE ON audit_events "
        "FOR EACH ROW EXECUTE FUNCTION chaperone_reject_audit_mutation()"
    ).execute_if(dialect="postgresql"),
)
event.listen(
    AuditEvent.__table__,
    "after_create",
    DDL(
        "CREATE TRIGGER chaperone_audit_no_truncate "
        "BEFORE TRUNCATE ON audit_events "
        "FOR EACH STATEMENT EXECUTE FUNCTION chaperone_reject_audit_mutation()"
    ).execute_if(dialect="postgresql"),
)
event.listen(
    AuditEvent.__table__,
    "before_drop",
    DDL("DROP TRIGGER IF EXISTS chaperone_audit_no_truncate ON audit_events").execute_if(
        dialect="postgresql"
    ),
)
event.listen(
    AuditEvent.__table__,
    "before_drop",
    DDL("DROP TRIGGER IF EXISTS chaperone_audit_no_update_delete ON audit_events").execute_if(
        dialect="postgresql"
    ),
)
event.listen(
    AuditEvent.__table__,
    "before_drop",
    DDL("DROP FUNCTION IF EXISTS chaperone_reject_audit_mutation()").execute_if(
        dialect="postgresql"
    ),
)
