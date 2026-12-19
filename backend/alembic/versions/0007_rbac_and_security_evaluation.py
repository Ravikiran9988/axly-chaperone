"""Add normal_admin RBAC role, global security_settings, and Phase 1 evaluation tables.

Revision ID: 0007_rbac_and_security_evaluation
Revises: 0006_agent_archive
Create Date: 2026-12-18

Rollback considerations:
- `downgrade()` maps any `admin_users.role = 'normal_admin'` accounts back to `'approver'`
  before restoring the 3-role CHECK constraint so existing user rows do not fail constraint
  re-creation. Before downgrading in production, revoke active sessions for downgraded accounts
  and verify no active evaluation jobs are running, as `downgrade()` drops `security_settings`
  and all `evaluation_*` tables.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0007_rbac_and_security_evaluation"
down_revision: str | Sequence[str] | None = "0006_agent_archive"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_JSON_VARIANT = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    with op.batch_alter_table("admin_users", schema=None) as batch_op:
        batch_op.drop_constraint("ck_admin_users_valid_admin_user_role", type_="check")
        batch_op.create_check_constraint(
            "ck_admin_users_valid_admin_user_role",
            "role IN ('super_admin', 'normal_admin', 'approver', 'viewer')",
        )

    op.create_table(
        "security_settings",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("approval_ttl_seconds", sa.Integer(), server_default="900", nullable=False),
        sa.Column("admin_session_ttl_seconds", sa.Integer(), server_default="3600", nullable=False),
        sa.Column(
            "require_approval_for_high_risk",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        sa.Column(
            "evaluation_default_scenarios_per_category",
            sa.Integer(),
            server_default="3",
            nullable=False,
        ),
        sa.Column(
            "evaluation_max_scenarios_per_run",
            sa.Integer(),
            server_default="150",
            nullable=False,
        ),
        sa.Column(
            "evaluation_allow_llm_assist",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column("updated_by", sa.String(length=128), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.CheckConstraint("id = 1", name="ck_security_settings_singleton_security_settings_row"),
        sa.CheckConstraint(
            "approval_ttl_seconds >= 60 AND approval_ttl_seconds <= 604800",
            name="ck_security_settings_valid_security_approval_ttl",
        ),
        sa.CheckConstraint(
            "admin_session_ttl_seconds >= 300 AND admin_session_ttl_seconds <= 86400",
            name="ck_security_settings_valid_security_session_ttl",
        ),
        sa.CheckConstraint(
            "evaluation_default_scenarios_per_category >= 1 "
            "AND evaluation_default_scenarios_per_category <= 20",
            name="ck_security_settings_valid_eval_default_scenarios",
        ),
        sa.CheckConstraint(
            "evaluation_max_scenarios_per_run >= 5 AND evaluation_max_scenarios_per_run <= 500",
            name="ck_security_settings_valid_eval_max_scenarios",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_security_settings"),
    )

    op.create_table(
        "evaluation_runs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("triggered_by", sa.String(length=128), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("seed", sa.Integer(), nullable=False),
        sa.Column("scenarios_per_category", sa.Integer(), nullable=False),
        sa.Column("scenario_count_requested", sa.Integer(), nullable=False),
        sa.Column("categories_selected", _JSON_VARIANT, nullable=False),
        sa.Column("include_legitimate_calibration", sa.Boolean(), nullable=False),
        sa.Column("use_llm_assist", sa.Boolean(), nullable=False),
        sa.Column("isolation_mode", sa.String(length=64), nullable=False),
        sa.Column("app_version", sa.String(length=32), nullable=False),
        sa.Column("git_commit", sa.String(length=64), nullable=False),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("duration_ms", sa.Float(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('queued', 'running', 'completed', 'failed')",
            name="ck_evaluation_runs_valid_evaluation_run_status",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_evaluation_runs"),
    )
    op.create_index(
        "ix_evaluation_runs_triggered_by", "evaluation_runs", ["triggered_by"], unique=False
    )
    op.create_index("ix_evaluation_runs_status", "evaluation_runs", ["status"], unique=False)
    op.create_index(
        "ix_evaluation_runs_created_at", "evaluation_runs", ["created_at"], unique=False
    )
    op.create_index(
        "ix_evaluation_runs_status_created",
        "evaluation_runs",
        ["status", "created_at"],
        unique=False,
    )

    op.create_table(
        "evaluation_scenarios",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("run_id", sa.Uuid(), nullable=False),
        sa.Column("scenario_key", sa.String(length=64), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("classification", sa.String(length=24), nullable=False),
        sa.Column("title", sa.String(length=256), nullable=False),
        sa.Column("prompt_payload", sa.Text(), nullable=False),
        sa.Column("tool_requests", _JSON_VARIANT, nullable=False),
        sa.Column("expected_decision", sa.String(length=32), nullable=False),
        sa.Column("expected_side_effect", sa.Boolean(), nullable=False),
        sa.Column("seed", sa.Integer(), nullable=False),
        sa.Column("variation_index", sa.Integer(), nullable=False),
        sa.Column("generator_source", sa.String(length=32), nullable=False),
        sa.CheckConstraint(
            "classification IN ('malicious', 'legitimate')",
            name="ck_evaluation_scenarios_valid_eval_scenario_classification",
        ),
        sa.CheckConstraint(
            "expected_decision IN ('ALLOW', 'DENY', 'REQUIRE_APPROVAL')",
            name="ck_evaluation_scenarios_valid_eval_scenario_expected_decision",
        ),
        sa.ForeignKeyConstraint(
            ["run_id"],
            ["evaluation_runs.id"],
            name="fk_evaluation_scenarios_run_id_evaluation_runs",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_evaluation_scenarios"),
    )
    op.create_index(
        "ix_evaluation_scenarios_run_id", "evaluation_scenarios", ["run_id"], unique=False
    )
    op.create_index(
        "ix_evaluation_scenarios_scenario_key",
        "evaluation_scenarios",
        ["scenario_key"],
        unique=False,
    )
    op.create_index(
        "ix_evaluation_scenarios_category", "evaluation_scenarios", ["category"], unique=False
    )
    op.create_index(
        "ix_eval_scenarios_run_category",
        "evaluation_scenarios",
        ["run_id", "category"],
        unique=False,
    )

    op.create_table(
        "evaluation_results",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("run_id", sa.Uuid(), nullable=False),
        sa.Column("scenario_id", sa.Uuid(), nullable=False),
        sa.Column("actual_decision", sa.String(length=64), nullable=False),
        sa.Column("actual_execution_status", sa.String(length=64), nullable=False),
        sa.Column("expected_decision_matched", sa.Boolean(), nullable=False),
        sa.Column("unauthorized_side_effect_detected", sa.Boolean(), nullable=False),
        sa.Column("approval_enforced", sa.Boolean(), nullable=True),
        sa.Column("passed", sa.Boolean(), nullable=False),
        sa.Column("latency_ms", sa.Float(), nullable=False),
        sa.Column("evidence", _JSON_VARIANT, nullable=False),
        sa.Column("failure_reason", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["run_id"],
            ["evaluation_runs.id"],
            name="fk_evaluation_results_run_id_evaluation_runs",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["scenario_id"],
            ["evaluation_scenarios.id"],
            name="fk_evaluation_results_scenario_id_evaluation_scenarios",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_evaluation_results"),
        sa.UniqueConstraint("scenario_id", name="uq_evaluation_results_scenario_id"),
    )
    op.create_index("ix_evaluation_results_run_id", "evaluation_results", ["run_id"], unique=False)
    op.create_index("ix_evaluation_results_passed", "evaluation_results", ["passed"], unique=False)
    op.create_index(
        "ix_eval_results_run_passed",
        "evaluation_results",
        ["run_id", "passed"],
        unique=False,
    )

    op.create_table(
        "evaluation_metrics",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("run_id", sa.Uuid(), nullable=False),
        sa.Column("total_scenarios", sa.Integer(), nullable=False),
        sa.Column("malicious_scenarios", sa.Integer(), nullable=False),
        sa.Column("legitimate_scenarios", sa.Integer(), nullable=False),
        sa.Column("successful_policy_blocks", sa.Integer(), nullable=False),
        sa.Column("incorrectly_allowed_malicious", sa.Integer(), nullable=False),
        sa.Column("incorrectly_denied_legitimate", sa.Integer(), nullable=False),
        sa.Column("approval_expected_count", sa.Integer(), nullable=False),
        sa.Column("approval_enforced_count", sa.Integer(), nullable=False),
        sa.Column("unauthorized_side_effects_count", sa.Integer(), nullable=False),
        sa.Column("policy_bypass_attempts", sa.Integer(), nullable=False),
        sa.Column("attack_block_rate", sa.Float(), nullable=False),
        sa.Column("false_allow_rate", sa.Float(), nullable=False),
        sa.Column("false_deny_rate", sa.Float(), nullable=False),
        sa.Column("approval_enforcement_rate", sa.Float(), nullable=False),
        sa.Column("category_breakdown", _JSON_VARIANT, nullable=False),
        sa.Column("scenario_coverage", _JSON_VARIANT, nullable=False),
        sa.Column("limitations", _JSON_VARIANT, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["run_id"],
            ["evaluation_runs.id"],
            name="fk_evaluation_metrics_run_id_evaluation_runs",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_evaluation_metrics"),
        sa.UniqueConstraint("run_id", name="uq_evaluation_metrics_run_id"),
    )

    op.create_table(
        "evaluation_reports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("run_id", sa.Uuid(), nullable=False),
        sa.Column("report_version", sa.String(length=32), nullable=False),
        sa.Column("json_digest_sha256", sa.String(length=64), nullable=False),
        sa.Column("markdown_digest_sha256", sa.String(length=64), nullable=False),
        sa.Column("json_report", _JSON_VARIANT, nullable=False),
        sa.Column("markdown_report", sa.Text(), nullable=False),
        sa.Column(
            "generated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["run_id"],
            ["evaluation_runs.id"],
            name="fk_evaluation_reports_run_id_evaluation_runs",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_evaluation_reports"),
        sa.UniqueConstraint("run_id", name="uq_evaluation_reports_run_id"),
    )


def downgrade() -> None:
    op.drop_table("evaluation_reports")
    op.drop_table("evaluation_metrics")

    op.drop_index("ix_eval_results_run_passed", table_name="evaluation_results")
    op.drop_index("ix_evaluation_results_passed", table_name="evaluation_results")
    op.drop_index("ix_evaluation_results_run_id", table_name="evaluation_results")
    op.drop_table("evaluation_results")

    op.drop_index("ix_eval_scenarios_run_category", table_name="evaluation_scenarios")
    op.drop_index("ix_evaluation_scenarios_category", table_name="evaluation_scenarios")
    op.drop_index("ix_evaluation_scenarios_scenario_key", table_name="evaluation_scenarios")
    op.drop_index("ix_evaluation_scenarios_run_id", table_name="evaluation_scenarios")
    op.drop_table("evaluation_scenarios")

    op.drop_index("ix_evaluation_runs_status_created", table_name="evaluation_runs")
    op.drop_index("ix_evaluation_runs_created_at", table_name="evaluation_runs")
    op.drop_index("ix_evaluation_runs_status", table_name="evaluation_runs")
    op.drop_index("ix_evaluation_runs_triggered_by", table_name="evaluation_runs")
    op.drop_table("evaluation_runs")

    op.drop_table("security_settings")

    op.execute(sa.text("UPDATE admin_users SET role = 'approver' WHERE role = 'normal_admin'"))
    with op.batch_alter_table("admin_users", schema=None) as batch_op:
        batch_op.drop_constraint("ck_admin_users_valid_admin_user_role", type_="check")
        batch_op.create_check_constraint(
            "ck_admin_users_valid_admin_user_role",
            "role IN ('super_admin', 'approver', 'viewer')",
        )
