"""Add reversible archived_at column to agents table.

Revision ID: 0006_agent_archive
Revises: 0005_audit_append_only
Create Date: 2026-12-06
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0006_agent_archive"
down_revision: str | Sequence[str] | None = "0005_audit_append_only"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("agents", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        )
    op.create_index("ix_agents_archived_at", "agents", ["archived_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_agents_archived_at", table_name="agents")
    with op.batch_alter_table("agents", schema=None) as batch_op:
        batch_op.drop_column("archived_at")
