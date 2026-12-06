"""Tests for agent authentication, admin separation, and one-time API key security."""

from __future__ import annotations

from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import Settings
from app.main import create_app


@pytest.mark.asyncio
async def test_agent_registration_returns_key_once_and_never_exposes_hash(
    client: AsyncClient,
    admin_headers: dict[str, str],
) -> None:
    create_resp = await client.post(
        "/api/v1/agents",
        headers=admin_headers,
        json={"name": "billing-agent", "description": "Reads approved invoices"},
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["api_key"].startswith("axly_ag_")
    assert "api_key_hash" not in created
    agent_id = created["id"]

    # List endpoint must never return raw api_key or api_key_hash
    list_resp = await client.get("/api/v1/agents", headers=admin_headers)
    assert list_resp.status_code == 200
    listed = list_resp.json()
    assert listed["total"] == 1
    item = listed["items"][0]
    assert "api_key" not in item
    assert "api_key_hash" not in item
    assert item["key_prefix"].startswith("axly_ag_")

    # Detail endpoint must never return raw api_key or api_key_hash
    detail_resp = await client.get(f"/api/v1/agents/{agent_id}", headers=admin_headers)
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert "api_key" not in detail
    assert "api_key_hash" not in detail


@pytest.mark.asyncio
async def test_agent_authentication_valid_invalid_missing_and_disabled(
    client: AsyncClient,
    admin_headers: dict[str, str],
) -> None:
    # Setup tool & agent
    tool_resp = await client.post(
        "/api/v1/tools",
        headers=admin_headers,
        json={
            "name": "file_reader",
            "description": "Reads workspace files",
            "category": "filesystem",
            "risk_level": "low",
        },
    )
    assert tool_resp.status_code == 201

    agent_resp = await client.post(
        "/api/v1/agents",
        headers=admin_headers,
        json={"name": "auth-test-agent"},
    )
    assert agent_resp.status_code == 201
    agent_data = agent_resp.json()
    agent_id = agent_data["id"]
    raw_key = agent_data["api_key"]

    payload = {
        "tool_name": "file_reader",
        "action": "read",
        "resource": "documents/invoice.txt",
        "arguments": {"path": "documents/invoice.txt"},
    }

    # 1. Missing API key -> 401
    missing_resp = await client.post("/api/v1/gateway/evaluate", json=payload)
    assert missing_resp.status_code == 401

    # 2. Invalid API key (wrong secret, matching format) -> 401
    tampered_key = f"{raw_key[:-4]}ZZZZ"
    invalid_resp = await client.post(
        "/api/v1/gateway/evaluate",
        headers={"X-Agent-Key": tampered_key},
        json=payload,
    )
    assert invalid_resp.status_code == 401

    # 3. Malformed API key -> 401
    malformed_resp = await client.post(
        "/api/v1/gateway/evaluate",
        headers={"X-Agent-Key": "not-a-valid-key"},
        json=payload,
    )
    assert malformed_resp.status_code == 401

    # 4. Valid API key -> 200 (default deny because no allow policy yet)
    valid_resp = await client.post(
        "/api/v1/gateway/evaluate",
        headers={"X-Agent-Key": raw_key},
        json=payload,
    )
    assert valid_resp.status_code == 200
    assert valid_resp.json()["decision"] == "DENY"

    # 5. Disable agent -> 403
    disable_resp = await client.patch(
        f"/api/v1/agents/{agent_id}/status",
        headers=admin_headers,
        json={"status": "disabled"},
    )
    assert disable_resp.status_code == 200
    assert disable_resp.json()["status"] == "disabled"

    disabled_gateway_resp = await client.post(
        "/api/v1/gateway/evaluate",
        headers={"X-Agent-Key": raw_key},
        json=payload,
    )
    assert disabled_gateway_resp.status_code == 403
    assert disabled_gateway_resp.json()["error"]["code"] == "AGENT_DISABLED"

    # 6. Re-enable agent -> 200 again
    enable_resp = await client.patch(
        f"/api/v1/agents/{agent_id}/status",
        headers=admin_headers,
        json={"status": "active"},
    )
    assert enable_resp.status_code == 200
    reenabled_resp = await client.post(
        "/api/v1/gateway/evaluate",
        headers={"X-Agent-Key": raw_key},
        json=payload,
    )
    assert reenabled_resp.status_code == 200


@pytest.mark.asyncio
async def test_admin_and_agent_credential_separation(
    client: AsyncClient,
    admin_headers: dict[str, str],
) -> None:
    agent_resp = await client.post(
        "/api/v1/agents",
        headers=admin_headers,
        json={"name": "non-admin-agent"},
    )
    raw_key = agent_resp.json()["api_key"]

    # Unauthenticated access to admin endpoints is rejected
    assert (await client.get("/api/v1/agents")).status_code == 401
    assert (await client.get("/api/v1/tools")).status_code == 401
    assert (await client.get("/api/v1/policies")).status_code == 401
    assert (await client.get("/api/v1/audit-events")).status_code == 401

    # Agent key cannot access admin endpoints
    assert (await client.get("/api/v1/agents", headers={"X-Admin-Key": raw_key})).status_code == 401
    assert (
        await client.post(
            "/api/v1/tools",
            headers={"X-Agent-Key": raw_key},
            json={
                "name": "rogue_tool",
                "description": "Should fail",
                "category": "system",
                "risk_level": "critical",
            },
        )
    ).status_code == 401

    # Admin key cannot authenticate as an agent on gateway
    gateway_with_admin = await client.post(
        "/api/v1/gateway/evaluate",
        headers={"X-Agent-Key": admin_headers["X-Admin-Key"]},
        json={"tool_name": "file_reader", "action": "read", "resource": "documents/a.txt"},
    )
    assert gateway_with_admin.status_code == 401


@pytest.mark.asyncio
async def test_unconfigured_admin_key_fails_closed(
    test_engine: AsyncEngine,
    tmp_path: Path,
) -> None:
    settings_without_admin = Settings(
        env="development",
        database_url=f"sqlite+aiosqlite:///{(tmp_path / 'unused.db').as_posix()}",
        admin_api_key=None,
        rate_limit_enabled=False,
    )
    app = create_app(settings=settings_without_admin, engine=test_engine)
    async with app.router.lifespan_context(app):
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://testserver",
        ) as unconfigured_client:
            resp = await unconfigured_client.get(
                "/api/v1/agents",
                headers={"X-Admin-Key": "anything"},
            )
            assert resp.status_code == 403
            assert resp.json()["error"]["code"] == "ADMIN_KEY_HEADER_DISABLED"
            unconfigured = await unconfigured_client.get("/api/v1/agents")
            assert unconfigured.status_code == 503
            assert unconfigured.json()["error"]["code"] == "ADMIN_NOT_CONFIGURED"


def test_production_disables_shared_admin_key_paths_and_needs_no_bootstrap_secret() -> None:
    production_settings = Settings(
        env="production",
        database_url="postgresql+asyncpg://app:StrongPass123!@db.internal:5432/chaperone",
        admin_api_key=None,
    )
    assert production_settings.allow_admin_api_key_header is False
    assert production_settings.allow_bootstrap_key_login is False
    assert production_settings.get_admin_api_key() is None

    with pytest.raises(ValueError, match="Shared administrator-key authentication is prohibited"):
        Settings(
            env="production",
            database_url="postgresql+asyncpg://app:StrongPass123!@db.internal:5432/chaperone",
            allow_admin_api_key_header=True,
        )

    with pytest.raises(ValueError, match="Shared administrator-key authentication is prohibited"):
        Settings(
            env="staging",
            database_url="postgresql+asyncpg://app:StrongPass123!@db.internal:5432/chaperone",
            allow_bootstrap_key_login=True,
        )


@pytest.mark.asyncio
async def test_agent_reversible_archive_lifecycle_rbac_and_history_preservation(
    client: AsyncClient,
    admin_headers: dict[str, str],
) -> None:
    # Provision named viewer, approver, and super_admin users
    for uname, role in (
        ("arch-viewer", "viewer"),
        ("arch-approver", "approver"),
        ("arch-super", "super_admin"),
    ):
        r = await client.post(
            "/api/v1/auth/users",
            headers=admin_headers,
            json={"username": uname, "password": "VeryStrongPassword!123", "role": role},
        )
        assert r.status_code == 201

    # Register tool, agent, policy, and create historical audit + pending approval
    await client.post(
        "/api/v1/tools",
        headers=admin_headers,
        json={
            "name": "email_tool",
            "description": "Mock email",
            "category": "communication",
            "risk_level": "high",
        },
    )
    ag_resp = await client.post(
        "/api/v1/agents",
        headers=admin_headers,
        json={"name": "archivable-agent", "description": "Test reversible archive"},
    )
    assert ag_resp.status_code == 201
    ag = ag_resp.json()
    assert ag["archived_at"] is None
    agent_id = ag["id"]
    raw_key = ag["api_key"]

    pol_resp = await client.post(
        "/api/v1/policies",
        headers=admin_headers,
        json={
            "name": "archivable-agent-approve-email",
            "agent_id": agent_id,
            "tool_name": "email_tool",
            "action": "send",
            "resource_scope": "*@company.com",
            "decision": "require_approval",
            "priority": 100,
        },
    )
    assert pol_resp.status_code == 201

    pend_resp = await client.post(
        "/api/v1/gateway/execute",
        headers={"X-Agent-Key": raw_key},
        json={
            "tool_name": "email_tool",
            "action": "send",
            "resource": "finance@company.com",
            "arguments": {"to": "finance@company.com", "subject": "Test", "body": "Body"},
        },
    )
    assert pend_resp.status_code == 202
    approval_id = pend_resp.json()["approval_id"]

    # Permanent DELETE does not exist
    assert (
        await client.delete(f"/api/v1/agents/{agent_id}", headers=admin_headers)
    ).status_code == 405

    # Viewer and Approver are forbidden from archiving/unarchiving (403 INSUFFICIENT_ROLE)
    for uname in ("arch-viewer", "arch-approver"):
        login_r = await client.post(
            "/api/v1/auth/login",
            json={"username": uname, "password": "VeryStrongPassword!123"},
        )
        csrf = login_r.json()["csrf_token"]
        arch_denied = await client.post(
            f"/api/v1/agents/{agent_id}/archive",
            headers={"X-CSRF-Token": csrf},
        )
        assert arch_denied.status_code == 403
        assert arch_denied.json()["error"]["code"] == "INSUFFICIENT_ROLE"
        await client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})

    # Super admin archives the active agent via cookie session + CSRF
    super_login = await client.post(
        "/api/v1/auth/login",
        json={"username": "arch-super", "password": "VeryStrongPassword!123"},
    )
    super_csrf = super_login.json()["csrf_token"]
    archive_resp = await client.post(
        f"/api/v1/agents/{agent_id}/archive",
        headers={"X-CSRF-Token": super_csrf},
    )
    assert archive_resp.status_code == 200
    archived_data = archive_resp.json()
    assert archived_data["status"] == "disabled"
    assert archived_data["archived_at"] is not None

    # Archiving an already archived agent returns 409
    assert (
        await client.post(
            f"/api/v1/agents/{agent_id}/archive",
            headers={"X-CSRF-Token": super_csrf},
        )
    ).status_code == 409

    # Archived agent is immediately blocked from authenticating on gateway
    blocked_eval = await client.post(
        "/api/v1/gateway/evaluate",
        headers={"X-Agent-Key": raw_key},
        json={
            "tool_name": "email_tool",
            "action": "send",
            "resource": "finance@company.com",
            "arguments": {"to": "finance@company.com", "subject": "Test", "body": "Body"},
        },
    )
    assert blocked_eval.status_code == 403
    assert blocked_eval.json()["error"]["code"] == "AGENT_DISABLED"

    # Default GET /api/v1/agents hides archived agents; include_archived & archived filters show it
    default_list = (await client.get("/api/v1/agents")).json()
    assert default_list["total"] == 0
    assert default_list["items"] == []

    included_list = (await client.get("/api/v1/agents?include_archived=true")).json()
    assert included_list["total"] == 1
    assert included_list["items"][0]["id"] == agent_id
    assert included_list["items"][0]["archived_at"] is not None

    archived_only_list = (await client.get("/api/v1/agents?archived=true")).json()
    assert archived_only_list["total"] == 1

    # Direct detail lookup still works
    assert (await client.get(f"/api/v1/agents/{agent_id}")).status_code == 200

    # Enabling an archived agent directly is blocked until unarchived
    enable_while_archived = await client.patch(
        f"/api/v1/agents/{agent_id}/status",
        headers={"X-CSRF-Token": super_csrf},
        json={"status": "active"},
    )
    assert enable_while_archived.status_code == 409
    assert enable_while_archived.json()["error"]["code"] == "AGENT_ARCHIVED"

    # Approving execution while the requesting agent is archived fails pre-execution check
    archived_approve = await client.post(
        f"/api/v1/approvals/{approval_id}/approve",
        headers={"X-CSRF-Token": super_csrf},
        json={"execute_now": True},
    )
    assert archived_approve.status_code == 403
    assert archived_approve.json()["error"]["code"] == "PRE_EXECUTION_POLICY_DENY"

    # Viewer/Approver cannot unarchive
    await client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": super_csrf})
    for uname in ("arch-viewer", "arch-approver"):
        login_r = await client.post(
            "/api/v1/auth/login",
            json={"username": uname, "password": "VeryStrongPassword!123"},
        )
        csrf = login_r.json()["csrf_token"]
        unarch_denied = await client.post(
            f"/api/v1/agents/{agent_id}/unarchive",
            headers={"X-CSRF-Token": csrf},
        )
        assert unarch_denied.status_code == 403
        await client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})

    # Super admin unarchives -> restores to DISABLED (NOT active!) and shows in default list
    super_login = await client.post(
        "/api/v1/auth/login",
        json={"username": "arch-super", "password": "VeryStrongPassword!123"},
    )
    super_csrf = super_login.json()["csrf_token"]
    unarchive_resp = await client.post(
        f"/api/v1/agents/{agent_id}/unarchive",
        headers={"X-CSRF-Token": super_csrf},
    )
    assert unarchive_resp.status_code == 200
    unarchived_data = unarchive_resp.json()
    assert unarchived_data["archived_at"] is None
    assert unarchived_data["status"] == "disabled"

    # Unarchiving a non-archived agent returns 409
    assert (
        await client.post(
            f"/api/v1/agents/{agent_id}/unarchive",
            headers={"X-CSRF-Token": super_csrf},
        )
    ).status_code == 409

    # Still blocked until admin explicitly enables it
    still_disabled_eval = await client.post(
        "/api/v1/gateway/evaluate",
        headers={"X-Agent-Key": raw_key},
        json={
            "tool_name": "email_tool",
            "action": "send",
            "resource": "finance@company.com",
            "arguments": {"to": "finance@company.com", "subject": "Test", "body": "Body"},
        },
    )
    assert still_disabled_eval.status_code == 403
    assert still_disabled_eval.json()["error"]["code"] == "AGENT_DISABLED"

    # Explicit enable restores access
    re_enable = await client.patch(
        f"/api/v1/agents/{agent_id}/status",
        headers={"X-CSRF-Token": super_csrf},
        json={"status": "active"},
    )
    assert re_enable.status_code == 200
    assert re_enable.json()["status"] == "active"

    restored_eval = await client.post(
        "/api/v1/gateway/evaluate",
        headers={"X-Agent-Key": raw_key},
        json={
            "tool_name": "email_tool",
            "action": "send",
            "resource": "finance@company.com",
            "arguments": {"to": "finance@company.com", "subject": "Test", "body": "Body"},
        },
    )
    assert restored_eval.status_code == 200

    # Policies, approvals, and audit events are completely preserved
    policies = (await client.get(f"/api/v1/policies?agent_id={agent_id}")).json()
    assert policies["total"] == 1
    approvals = (await client.get(f"/api/v1/approvals?agent_id={agent_id}")).json()
    assert approvals["total"] == 1
    assert approvals["items"][0]["id"] == approval_id
    audits = (await client.get(f"/api/v1/audit-events?agent_id={agent_id}")).json()
    assert audits["total"] >= 3
