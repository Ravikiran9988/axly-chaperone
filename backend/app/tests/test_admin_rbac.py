"""Comprehensive acceptance and security boundary tests for Super Admin vs Normal Admin RBAC."""

from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.core.config import Settings
from app.core.security import generate_agent_api_key, hash_password
from app.main import create_app
from app.models.admin import AdminSession, AdminUser
from app.models.agent import Agent
from app.models.audit import AuditEvent
from app.models.enums import (
    AdminRole,
    AdminStatus,
    AgentStatus,
    AuditEventType,
    PolicyDecision,
    RiskLevel,
)
from app.models.policy import Policy
from app.models.tool import Tool
from app.services.audit_service import AuditService


async def _seed_user(
    session: AsyncSession,
    settings: Settings,
    *,
    username: str,
    password: str,
    role: AdminRole,
    status: AdminStatus = AdminStatus.ACTIVE,
) -> AdminUser:
    user = AdminUser(
        username=username,
        password_hash=hash_password(
            password,
            iterations=settings.api_key_hash_iterations,
            pepper=settings.get_api_key_pepper(),
        ),
        role=role.value,
        status=status.value,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


async def _seed_approval_workflow_fixture(session: AsyncSession, settings: Settings) -> str:
    generated = generate_agent_api_key(
        iterations=settings.api_key_hash_iterations,
        pepper=settings.get_api_key_pepper(),
    )
    agent = Agent(
        name="ops-test-agent",
        description="Test agent for Normal Admin approval test.",
        key_id=generated.key_id,
        key_prefix=generated.key_prefix,
        api_key_hash=generated.key_hash,
        status=AgentStatus.ACTIVE.value,
    )
    tool = Tool(
        name="email_tool",
        category="communication",
        description="Mock email tool",
        risk_level=RiskLevel.MEDIUM.value,
        enabled=True,
    )
    session.add_all([agent, tool])
    await session.flush()

    policy = Policy(
        name="require-approval-email-send",
        agent_id=agent.id,
        tool_name="email_tool",
        action="send",
        resource_scope="*",
        decision=PolicyDecision.REQUIRE_APPROVAL.value,
        priority=100,
        enabled=True,
    )
    session.add(policy)
    await session.commit()
    return generated.raw_key


async def _login_headers(
    client: AsyncClient,
    *,
    username: str,
    password: str,
) -> tuple[dict[str, str], dict[str, str], dict[str, object]]:
    client.cookies.clear()
    resp = await client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert resp.status_code == 200, resp.text
    payload = resp.json()
    session_cookie = resp.cookies.get("chaperone_session")
    csrf_cookie = resp.cookies.get("chaperone_csrf")
    client.cookies.clear()
    assert session_cookie and csrf_cookie
    cookie_header = f"chaperone_session={session_cookie}; chaperone_csrf={csrf_cookie}"
    read_headers = {"Cookie": cookie_header}
    write_headers = {"Cookie": cookie_header, "X-CSRF-Token": payload["csrf_token"]}
    return read_headers, write_headers, payload


@pytest.mark.asyncio
async def test_super_admin_lifecycle_user_creation_and_session_revocation(
    client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
) -> None:
    """Super Admin can manage accounts, disable Normal Admins, and revoke active sessions."""
    super_admin = await _seed_user(
        db_session,
        test_settings,
        username="ravi-admin",
        password="SuperStrongPassword123!",
        role=AdminRole.SUPER_ADMIN,
    )
    disabled_demo = await _seed_user(
        db_session,
        test_settings,
        username="hackathon-demo",
        password="DemoDisabledPassword123!",
        role=AdminRole.VIEWER,
        status=AdminStatus.DISABLED,
    )

    # Disabled account cannot authenticate
    disabled_login = await client.post(
        "/api/v1/auth/login",
        json={"username": "hackathon-demo", "password": "DemoDisabledPassword123!"},
    )
    assert disabled_login.status_code == 403
    assert disabled_login.json()["error"]["code"] == "ADMIN_ACCOUNT_DISABLED"

    sa_read, sa_write, sa_session = await _login_headers(
        client,
        username="ravi-admin",
        password="SuperStrongPassword123!",
    )
    assert sa_session["role"] == "super_admin"
    assert "admin_users:manage" in sa_session["permissions"]
    assert "evaluation:run" in sa_session["permissions"]

    # Super Admin dashboard is accessible
    dash_resp = await client.get("/api/v1/dashboards/super-admin", headers=sa_read)
    assert dash_resp.status_code == 200
    dash_data = dash_resp.json()
    assert dash_data["admin_summary"]["disabled_users"] == 1
    assert "pepper_configured" in dash_data["security_settings"]

    # Super Admin creates a Normal Admin
    create_resp = await client.post(
        "/api/v1/auth/users",
        json={
            "username": "ops-normal-01",
            "password": "NormalStrongPassword123!",
            "role": "normal_admin",
        },
        headers=sa_write,
    )
    assert create_resp.status_code == 201, create_resp.text
    created_normal = create_resp.json()
    assert created_normal["role"] == "normal_admin"
    assert "password_hash" not in created_normal

    # Super Admin can also create another Super Admin
    create_sa2 = await client.post(
        "/api/v1/auth/users",
        json={
            "username": "super-backup",
            "password": "BackupSuperPassword123!",
            "role": "super_admin",
        },
        headers=sa_write,
    )
    assert create_sa2.status_code == 201

    # Normal Admin signs in and establishes an active session
    na_read, _na_write, na_session = await _login_headers(
        client,
        username="ops-normal-01",
        password="NormalStrongPassword123!",
    )
    assert na_session["role"] == "normal_admin"
    assert "approvals:process" in na_session["permissions"]
    assert "admin_users:manage" not in na_session["permissions"]

    # Active session appears in session inventory without exposing token hashes
    sessions_resp = await client.get("/api/v1/auth/sessions", headers=sa_read)
    assert sessions_resp.status_code == 200
    sessions_list = sessions_resp.json()
    assert len(sessions_list) >= 2
    assert all("token_hash" not in item and "csrf_token" not in item for item in sessions_list)

    # Disabling Normal Admin revokes active sessions immediately
    disable_resp = await client.patch(
        f"/api/v1/auth/users/{created_normal['id']}",
        json={"status": "disabled"},
        headers=sa_write,
    )
    assert disable_resp.status_code == 200
    assert disable_resp.json()["status"] == "disabled"

    # Revoked session cannot be reused
    reused_session = await client.get("/api/v1/auth/session", headers=na_read)
    assert reused_session.status_code == 401

    # Disabled user cannot log in again
    relogin_disabled = await client.post(
        "/api/v1/auth/login",
        json={"username": "ops-normal-01", "password": "NormalStrongPassword123!"},
    )
    assert relogin_disabled.status_code == 403
    assert relogin_disabled.json()["error"]["code"] == "ADMIN_ACCOUNT_DISABLED"

    # Re-enable and explicitly revoke via session endpoint
    await client.patch(
        f"/api/v1/auth/users/{created_normal['id']}",
        json={"status": "active"},
        headers=sa_write,
    )
    na_read_2, _na_write_2, na_session_2 = await _login_headers(
        client,
        username="ops-normal-01",
        password="NormalStrongPassword123!",
    )
    revoke_one = await client.post(
        f"/api/v1/auth/sessions/{na_session_2['session_id']}/revoke",
        headers=sa_write,
    )
    assert revoke_one.status_code == 200
    assert revoke_one.json()["revoked_count"] == 1
    assert (await client.get("/api/v1/auth/session", headers=na_read_2)).status_code == 401

    # Anti-self-demotion & anti-self-disable safeguards
    self_demote = await client.patch(
        f"/api/v1/auth/users/{super_admin.id}",
        json={"role": "normal_admin"},
        headers=sa_write,
    )
    assert self_demote.status_code == 403
    assert self_demote.json()["error"]["code"] == "SELF_ROLE_CHANGE_FORBIDDEN"

    self_disable = await client.patch(
        f"/api/v1/auth/users/{super_admin.id}",
        json={"status": "disabled"},
        headers=sa_write,
    )
    assert self_disable.status_code == 409
    assert self_disable.json()["error"]["code"] == "SELF_DISABLE_FORBIDDEN"

    # Anti-self-delete safeguard
    self_delete = await client.delete(
        f"/api/v1/auth/users/{super_admin.id}",
        headers=sa_write,
    )
    assert self_delete.status_code == 409
    assert self_delete.json()["error"]["code"] == "SELF_DELETE_FORBIDDEN"

    # Super Admin can delete Normal Admin and purge its sessions while recording audit trail
    na_read_3, _na_write_3, _na_sess_3 = await _login_headers(
        client,
        username="ops-normal-01",
        password="NormalStrongPassword123!",
    )
    delete_normal = await client.delete(
        f"/api/v1/auth/users/{created_normal['id']}",
        headers=sa_write,
    )
    assert delete_normal.status_code == 200, delete_normal.text
    delete_payload = delete_normal.json()
    assert delete_payload["deleted"] is True
    assert delete_payload["username"] == "ops-normal-01"
    assert delete_payload["revoked_sessions"] >= 1

    # Deleted user's session and credentials no longer work
    assert (await client.get("/api/v1/auth/session", headers=na_read_3)).status_code == 401
    assert (
        await client.post(
            "/api/v1/auth/login",
            json={"username": "ops-normal-01", "password": "NormalStrongPassword123!"},
        )
    ).status_code == 401
    remaining_users = (await client.get("/api/v1/auth/users", headers=sa_read)).json()
    assert all(u["username"] != "ops-normal-01" for u in remaining_users)
    delete_audit = (
        await db_session.execute(
            select(AuditEvent).where(
                AuditEvent.event_type == AuditEventType.ADMIN_USER_DELETED.value,
                AuditEvent.resource == "admin_users/ops-normal-01",
            )
        )
    ).scalar_one_or_none()
    assert delete_audit is not None

    # Verify hackathon-demo remained disabled and ravi-admin remained active
    db_demo = (
        await db_session.execute(select(AdminUser).where(AdminUser.id == disabled_demo.id))
    ).scalar_one()
    db_ravi = (
        await db_session.execute(select(AdminUser).where(AdminUser.id == super_admin.id))
    ).scalar_one()
    assert db_demo.status == AdminStatus.DISABLED.value
    assert db_ravi.status == AdminStatus.ACTIVE.value
    assert db_ravi.role == AdminRole.SUPER_ADMIN.value


@pytest.mark.asyncio
async def test_last_active_super_admin_cannot_be_disabled_or_demoted(
    client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
    admin_headers: dict[str, str],
) -> None:
    """Protect against accidental lockout when only one active Super Admin exists."""
    sole_super = await _seed_user(
        db_session,
        test_settings,
        username="sole-super",
        password="SoleSuperPassword123!",
        role=AdminRole.SUPER_ADMIN,
    )
    demote_resp = await client.patch(
        f"/api/v1/auth/users/{sole_super.id}",
        json={"role": "normal_admin"},
        headers=admin_headers,
    )
    assert demote_resp.status_code == 409
    assert demote_resp.json()["error"]["code"] == "LAST_SUPER_ADMIN_PROTECTED"

    disable_resp = await client.patch(
        f"/api/v1/auth/users/{sole_super.id}",
        json={"status": "disabled"},
        headers=admin_headers,
    )
    assert disable_resp.status_code == 409
    assert disable_resp.json()["error"]["code"] == "LAST_SUPER_ADMIN_PROTECTED"

    delete_resp = await client.delete(
        f"/api/v1/auth/users/{sole_super.id}",
        headers=admin_headers,
    )
    assert delete_resp.status_code == 409
    assert delete_resp.json()["error"]["code"] == "LAST_SUPER_ADMIN_PROTECTED"


@pytest.mark.asyncio
async def test_normal_admin_restrictions_and_permitted_operations(
    client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
) -> None:
    """Normal Admin can execute permitted ops & approvals but cannot access Super Admin APIs."""
    super_admin = await _seed_user(
        db_session,
        test_settings,
        username="ravi-admin",
        password="SuperStrongPassword123!",
        role=AdminRole.SUPER_ADMIN,
    )
    normal_admin = await _seed_user(
        db_session,
        test_settings,
        username="ops-admin",
        password="NormalStrongPassword123!",
        role=AdminRole.NORMAL_ADMIN,
    )
    raw_agent_key = await _seed_approval_workflow_fixture(db_session, test_settings)

    sa_read, sa_write, _ = await _login_headers(
        client, username="ravi-admin", password="SuperStrongPassword123!"
    )
    na_read, na_write, na_session = await _login_headers(
        client, username="ops-admin", password="NormalStrongPassword123!"
    )
    assert na_session["role"] == "normal_admin"

    # Trigger one system-level audit event as Super Admin so we verify audit scope isolation
    sec_patch = await client.patch(
        "/api/v1/security-settings",
        json={"approval_ttl_seconds": 1200},
        headers=sa_write,
    )
    assert sec_patch.status_code == 200

    # Normal Admin gets Operational Dashboard only (never Super Admin dashboard)
    op_dash = await client.get("/api/v1/dashboards/normal-admin", headers=na_read)
    assert op_dash.status_code == 200
    op_body = op_dash.json()
    assert op_body["permitted_capabilities"]["can_process_approvals"] is True
    assert op_body["permitted_capabilities"]["can_execute_tools"] is True
    assert "admin_summary" not in op_body
    assert "pepper_configured" not in op_body

    # Blocked Super Admin dashboard
    sa_dash_attempt = await client.get("/api/v1/dashboards/super-admin", headers=na_read)
    assert sa_dash_attempt.status_code == 403
    assert sa_dash_attempt.json()["error"]["code"] == "INSUFFICIENT_ROLE"

    # Normal Admin cannot create admin accounts, list admin users, promote self, or disable Super
    assert (
        await client.post(
            "/api/v1/auth/users",
            json={"username": "rogue", "password": "RoguePassword123!", "role": "super_admin"},
            headers=na_write,
        )
    ).status_code == 403

    assert (await client.get("/api/v1/auth/users", headers=na_read)).status_code == 403
    assert (await client.get("/api/v1/auth/sessions", headers=na_read)).status_code == 403

    self_promote = await client.patch(
        f"/api/v1/auth/users/{normal_admin.id}",
        json={"role": "super_admin"},
        headers=na_write,
    )
    assert self_promote.status_code == 403

    disable_super = await client.patch(
        f"/api/v1/auth/users/{super_admin.id}",
        json={"status": "disabled"},
        headers=na_write,
    )
    assert disable_super.status_code == 403

    delete_super = await client.delete(
        f"/api/v1/auth/users/{super_admin.id}",
        headers=na_write,
    )
    assert delete_super.status_code == 403

    delete_self_na = await client.delete(
        f"/api/v1/auth/users/{normal_admin.id}",
        headers=na_write,
    )
    assert delete_self_na.status_code == 403

    # Normal Admin cannot view or mutate global security settings
    assert (await client.get("/api/v1/security-settings", headers=na_read)).status_code == 403
    assert (
        await client.patch(
            "/api/v1/security-settings",
            json={"approval_ttl_seconds": 300},
            headers=na_write,
        )
    ).status_code == 403

    # Normal Admin cannot manage agents, tools, or policies
    assert (
        await client.post(
            "/api/v1/agents",
            json={"name": "rogue-agent"},
            headers=na_write,
        )
    ).status_code == 403
    assert (
        await client.post(
            "/api/v1/tools",
            json={"name": "shell_tool", "category": "system", "risk_level": "high"},
            headers=na_write,
        )
    ).status_code == 403
    assert (
        await client.post(
            "/api/v1/policies",
            json={
                "name": "rogue-allow",
                "tool_name": "file_tool",
                "action": "read",
                "resource_scope": "*",
                "decision": "allow",
            },
            headers=na_write,
        )
    ).status_code == 403

    # Normal Admin cannot access evaluation controls or reports
    assert (await client.get("/api/v1/evaluations/categories", headers=na_read)).status_code == 403
    assert (
        await client.post(
            "/api/v1/evaluations/runs",
            json={"seed": 42, "scenarios_per_category": 1, "run_in_background": False},
            headers=na_write,
        )
    ).status_code == 403
    assert (await client.get("/api/v1/evaluations/runs", headers=na_read)).status_code == 403

    # Normal Admin cannot run full audit chain integrity endpoint and cannot see system events
    assert (await client.get("/api/v1/audit-events/integrity", headers=na_read)).status_code == 403

    audit_na = await client.get("/api/v1/audit-events", headers=na_read)
    assert audit_na.status_code == 200
    assert all(
        ev["tool_name"] not in {"admin_rbac", "security_settings", "security_evaluation"}
        for ev in audit_na.json()["items"]
    )

    audit_sa = await client.get("/api/v1/audit-events?tool_name=security_settings", headers=sa_read)
    assert audit_sa.status_code == 200
    sec_event_id = audit_sa.json()["items"][0]["id"]
    assert (
        await client.get(f"/api/v1/audit-events/{sec_event_id}", headers=na_read)
    ).status_code == 403

    # Normal Admin CAN inspect playground status (with can_execute=True) and process approvals
    pg_status = await client.get("/api/v1/playground/status", headers=na_read)
    assert pg_status.status_code == 200
    assert pg_status.json()["can_execute"] is True

    exec_req = await client.post(
        "/api/v1/gateway/execute",
        headers={"X-Agent-Key": raw_agent_key, "Idempotency-Key": "na-approval-test-001"},
        json={
            "tool_name": "email_tool",
            "action": "send",
            "resource": "ops-review@example.com",
            "arguments": {"subject": "Review item", "body": "Requires Normal Admin signoff."},
        },
    )
    assert exec_req.status_code == 202
    approval_id = exec_req.json()["approval_id"]

    approve_resp = await client.post(
        f"/api/v1/approvals/{approval_id}/approve",
        json={"comment": "Verified and approved by Normal Admin.", "execute_now": True},
        headers=na_write,
    )
    assert approve_resp.status_code == 200
    assert approve_resp.json()["execution_status"] == "EXECUTED"


@pytest.mark.asyncio
async def test_role_spoofing_csrf_and_audit_integrity_remain_enforced(
    client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
) -> None:
    """Backend rejects CSRF omission, forged role headers, and keeps audit chain intact."""
    await _seed_user(
        db_session,
        test_settings,
        username="ravi-admin",
        password="SuperStrongPassword123!",
        role=AdminRole.SUPER_ADMIN,
    )
    await _seed_user(
        db_session,
        test_settings,
        username="ops-limited",
        password="NormalStrongPassword123!",
        role=AdminRole.NORMAL_ADMIN,
    )

    sa_read, _sa_write, _ = await _login_headers(
        client, username="ravi-admin", password="SuperStrongPassword123!"
    )
    _na_read, na_write, _ = await _login_headers(
        client, username="ops-limited", password="NormalStrongPassword123!"
    )

    # Spoofed client headers cannot elevate Normal Admin
    spoof_resp = await client.get(
        "/api/v1/security-settings",
        headers={
            **na_write,
            "X-Admin-Role": "super_admin",
            "X-Role": "super_admin",
        },
    )
    assert spoof_resp.status_code == 403

    # Missing CSRF token fails closed even for Super Admin
    missing_csrf = await client.patch(
        "/api/v1/security-settings",
        json={"approval_ttl_seconds": 600},
        headers=sa_read,
    )
    assert missing_csrf.status_code == 403

    missing_csrf_delete = await client.delete(
        "/api/v1/auth/users/00000000-0000-0000-0000-000000000001",
        headers=sa_read,
    )
    assert missing_csrf_delete.status_code == 403

    # Tampered/forged session cookie cannot authenticate
    assert (
        await client.get(
            "/api/v1/auth/session",
            headers={"Cookie": "chaperone_session=forged-session-token-value"},
        )
    ).status_code == 401

    # Verify audit hash chain remains cryptographically valid after RBAC operations
    audit_svc = AuditService()
    integrity = await audit_svc.verify_integrity(db_session)
    assert integrity["intact"] is True
    assert integrity["tampered"] == 0
    integrity_resp = await client.get("/api/v1/audit-events/integrity", headers=sa_read)
    assert integrity_resp.status_code == 200
    assert integrity_resp.json()["intact"] is True

    all_sessions = list((await db_session.execute(select(AdminSession))).scalars().all())
    assert len(all_sessions) >= 2


@pytest.mark.asyncio
async def test_cors_allows_delete_preflight_for_configured_origin(
    test_engine: AsyncEngine,
    test_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify default Settings and CORS middleware authorize DELETE preflight."""
    monkeypatch.delenv("CHAPERONE_CORS_ALLOW_METHODS", raising=False)
    default_settings = Settings(_env_file=None, database_url=test_settings.database_url)
    assert "DELETE" in default_settings.cors_allow_methods

    cors_settings = test_settings.model_copy(
        update={
            "cors_origins": ["https://chaperone.axly.in"],
            "cors_allow_methods": default_settings.cors_allow_methods,
        }
    )

    app = create_app(settings=cors_settings, engine=test_engine)
    async with app.router.lifespan_context(app):
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://testserver",
        ) as cors_client:
            preflight = await cors_client.options(
                "/api/v1/auth/users/00000000-0000-0000-0000-000000000001",
                headers={
                    "Origin": "https://chaperone.axly.in",
                    "Access-Control-Request-Method": "DELETE",
                    "Access-Control-Request-Headers": "Content-Type,X-CSRF-Token",
                },
            )
            assert preflight.status_code == 200
            allow_methods = preflight.headers.get("access-control-allow-methods", "")
            assert "DELETE" in allow_methods
