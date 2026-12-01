"""Database-level append-only protection for PostgreSQL audit events.

Revision ID: 0005_audit_append_only
Revises: 0004_security_remediation
Create Date: 2026-12-01
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0005_audit_append_only"
down_revision: str | Sequence[str] | None = "0004_security_remediation"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # These database triggers are PostgreSQL-specific. SQLite remains a lightweight
    # migration-test dialect and relies on ORM immutability plus hash-chain checks.
    if op.get_bind().dialect.name != "postgresql":
        return

    op.execute(
        """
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
    )
    op.execute(
        """
        CREATE TRIGGER chaperone_audit_no_update_delete
        BEFORE UPDATE OR DELETE ON audit_events
        FOR EACH ROW EXECUTE FUNCTION chaperone_reject_audit_mutation()
        """
    )
    op.execute(
        """
        CREATE TRIGGER chaperone_audit_no_truncate
        BEFORE TRUNCATE ON audit_events
        FOR EACH STATEMENT EXECUTE FUNCTION chaperone_reject_audit_mutation()
        """
    )


def downgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return

    op.execute("DROP TRIGGER IF EXISTS chaperone_audit_no_truncate ON audit_events")
    op.execute("DROP TRIGGER IF EXISTS chaperone_audit_no_update_delete ON audit_events")
    op.execute("DROP FUNCTION IF EXISTS chaperone_reject_audit_mutation()")
