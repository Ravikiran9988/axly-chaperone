"""Global security governance settings ORM model (non-secret runtime configuration)."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.types import UTCDateTime, utc_now


class SecuritySetting(Base):
    """Singleton global security posture managed strictly by Super Admins."""

    __tablename__ = "security_settings"
    __table_args__ = (
        CheckConstraint("id = 1", name="singleton_security_settings_row"),
        CheckConstraint(
            "approval_ttl_seconds >= 60 AND approval_ttl_seconds <= 604800",
            name="valid_security_approval_ttl",
        ),
        CheckConstraint(
            "admin_session_ttl_seconds >= 300 AND admin_session_ttl_seconds <= 86400",
            name="valid_security_session_ttl",
        ),
        CheckConstraint(
            "evaluation_default_scenarios_per_category >= 1 "
            "AND evaluation_default_scenarios_per_category <= 20",
            name="valid_eval_default_scenarios",
        ),
        CheckConstraint(
            "evaluation_max_scenarios_per_run >= 5 AND evaluation_max_scenarios_per_run <= 500",
            name="valid_eval_max_scenarios",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    approval_ttl_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=900)
    admin_session_ttl_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=3600)
    require_approval_for_high_risk: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )
    evaluation_default_scenarios_per_category: Mapped[int] = mapped_column(
        Integer, nullable=False, default=3
    )
    evaluation_max_scenarios_per_run: Mapped[int] = mapped_column(
        Integer, nullable=False, default=150
    )
    evaluation_allow_llm_assist: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    updated_by: Mapped[str | None] = mapped_column(String(128), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime,
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
        server_default=func.now(),
    )
