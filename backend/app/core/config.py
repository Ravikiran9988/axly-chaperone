"""Environment-based application configuration with fail-closed security validation."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed application settings loaded from environment variables and optional .env file."""

    model_config = SettingsConfigDict(
        env_prefix="CHAPERONE_",
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    env: Literal["development", "staging", "production", "test"] = "development"
    app_name: str = "AXLY Chaperone"
    app_version: str = "0.1.0"
    log_level: str = "INFO"
    log_json: bool = True

    # PostgreSQL async database URL
    database_url: str = "postgresql+asyncpg://postgres:CHANGE_ME@localhost:5432/axly_chaperone"
    db_echo: bool = False
    db_pool_size: int = Field(default=10, ge=1, le=100)
    db_max_overflow: int = Field(default=20, ge=0, le=100)

    # Admin bootstrap key — intentionally has no hardcoded default
    admin_api_key: SecretStr | None = None

    # Optional global pepper mixed into agent API key hashes
    api_key_pepper: SecretStr | None = None
    api_key_hash_iterations: int = Field(default=200_000, ge=10_000, le=2_000_000)

    # Restrictive CORS defaults
    cors_origins: list[str] = Field(default_factory=list)
    cors_allow_methods: list[str] = Field(
        default_factory=lambda: ["GET", "POST", "PATCH", "DELETE"]
    )
    cors_allow_headers: list[str] = Field(
        default_factory=lambda: [
            "Content-Type",
            "X-Admin-Key",
            "X-Agent-Key",
            "X-Correlation-ID",
            "X-CSRF-Token",
        ]
    )

    # Admin session cookies, CSRF & auth controls
    admin_session_ttl_seconds: int = Field(default=3600, ge=60, le=86_400)
    session_cookie_name: str = "chaperone_session"
    csrf_cookie_name: str = "chaperone_csrf"
    cookie_secure: bool | None = None
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    # Shared-key administrator access is opt-in for development/test only.
    allow_admin_api_key_header: bool = False
    allow_bootstrap_key_login: bool = False

    # Phase 1 in-memory rate limiting strategy
    rate_limit_enabled: bool = True
    rate_limit_requests: int = Field(default=120, ge=1, le=100_000)
    rate_limit_window_seconds: int = Field(default=60, ge=1, le=86_400)

    # Security limits on gateway payloads
    max_resource_length: int = Field(default=1024, ge=64, le=4096)
    max_request_body_bytes: int = Field(default=262_144, ge=4096, le=10_485_760)

    # Phase 2: Sandbox, approvals, execution timeouts, and MCP defaults
    sandbox_dir: str = "sandbox_data"
    approval_ttl_seconds: int = Field(default=900, ge=10, le=604_800)
    tool_execution_timeout_seconds: float = Field(default=5.0, ge=0.1, le=60.0)
    max_file_size_bytes: int = Field(default=1_048_576, ge=1024, le=10_485_760)
    max_argument_payload_bytes: int = Field(default=32_768, ge=512, le=262_144)
    mcp_agent_key: SecretStr | None = None

    @model_validator(mode="after")
    def validate_security_posture(self) -> Settings:
        """Fail closed on unsafe configurations in staging/production."""
        if self.env in {"production", "staging"}:
            if self.allow_admin_api_key_header or self.allow_bootstrap_key_login:
                raise ValueError(
                    "Shared administrator-key authentication is prohibited in staging/production; "
                    "use named administrator accounts and server-managed sessions."
                )
            if "*" in self.cors_origins:
                raise ValueError(
                    "Wildcard '*' CORS origins are prohibited in staging/production environments."
                )
            if "CHANGE_ME" in self.database_url:
                raise ValueError(
                    "CHAPERONE_DATABASE_URL contains placeholder credentials in staging/production."
                )
        return self

    def get_admin_api_key(self) -> str | None:
        """Return configured admin API key value if present and non-empty."""
        if self.admin_api_key is None:
            return None
        value = self.admin_api_key.get_secret_value().strip()
        return value or None

    def get_api_key_pepper(self) -> str | None:
        """Return optional global pepper value if configured."""
        if self.api_key_pepper is None:
            return None
        value = self.api_key_pepper.get_secret_value()
        return value or None

    def resolve_cookie_secure(self) -> bool:
        """Use Secure cookies in staging/production unless explicitly configured."""
        if self.cookie_secure is not None:
            return self.cookie_secure
        return self.env in {"production", "staging"}


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
