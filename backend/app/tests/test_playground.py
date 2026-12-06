"""Tests for the interactive Agent Playground API, MCP security, RBAC, and verification."""

from __future__ import annotations

import json
import logging
from typing import Any
from unittest.mock import patch

import httpx
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from app.adapters.base import AdapterExecutionResult
from app.adapters.file_adapter import FileToolAdapter
from app.core.config import Settings
from app.core.database import build_session_factory
from app.main import create_app
from app.models.agent import Agent
from app.models.audit import AuditEvent
from app.models.enums import AgentStatus, RiskLevel
from app.models.mock_state import MockEmailRecord
from app.schemas.agent import AgentCreateRequest
from app.schemas.policy import PolicyCreateRequest
from app.schemas.tool import ToolCreateRequest
from app.services.agent_service import AgentService
from app.services.audit_service import AuditService
from app.services.policy_service import PolicyService
from app.services.tool_service import ToolService


async def _seed_playground_fixtures(
    test_engine: AsyncEngine,
    test_settings: Settings,
) -> dict[str, Any]:
    session_factory = build_session_factory(test_engine)
    agent_svc = AgentService()
    tool_svc = ToolService()
    policy_svc = PolicyService()

    async with session_factory() as session:
        await tool_svc.register_tool(
            session,
            ToolCreateRequest(
                name="file_tool",
                description="Sandboxed file tool",
                category="filesystem",
                risk_level=RiskLevel.MEDIUM,
            ),
        )
        await tool_svc.register_tool(
            session,
            ToolCreateRequest(
                name="email_tool",
                description="Mock email tool",
                category="communication",
                risk_level=RiskLevel.HIGH,
            ),
        )
        await tool_svc.register_tool(
            session,
            ToolCreateRequest(
                name="database_tool",
                description="Demo DB tool",
                category="database",
                risk_level=RiskLevel.MEDIUM,
            ),
        )

        active_agent, active_key = await agent_svc.register_agent(
            session,
            AgentCreateRequest(
                name="pg-groq-agent",
                description="Active Playground test agent",
            ),
            settings=test_settings,
        )
        disabled_agent, _ = await agent_svc.register_agent(
            session,
            AgentCreateRequest(name="pg-disabled-agent", description="Disabled agent"),
            settings=test_settings,
        )
        await agent_svc.update_status(session, disabled_agent.id, AgentStatus.DISABLED)

        archived_agent, _ = await agent_svc.register_agent(
            session,
            AgentCreateRequest(name="pg-archived-agent", description="Archived agent"),
            settings=test_settings,
        )
        await agent_svc.archive_agent(session, archived_agent.id)

        await policy_svc.create_policy(
            session,
            PolicyCreateRequest(
                name="pg-allow-read-docs",
                description="Allow reading documents/*",
                agent_id=active_agent.id,
                tool_name="file_tool",
                action="read",
                resource_scope="documents/*",
                decision="allow",
                priority=100,
            ),
        )
        await policy_svc.create_policy(
            session,
            PolicyCreateRequest(
                name="pg-allow-write-docs",
                description="Allow writing documents/*",
                agent_id=active_agent.id,
                tool_name="file_tool",
                action="write",
                resource_scope="documents/*",
                decision="allow",
                priority=100,
            ),
        )
        await policy_svc.create_policy(
            session,
            PolicyCreateRequest(
                name="pg-require-company-email",
                description="Require approval for *@company.com",
                agent_id=active_agent.id,
                tool_name="email_tool",
                action="send",
                resource_scope="*@company.com",
                decision="require_approval",
                priority=100,
            ),
        )
        await policy_svc.create_policy(
            session,
            PolicyCreateRequest(
                name="pg-deny-private-files",
                description="Global deny for private/*",
                agent_id=None,
                tool_name="file_tool",
                action="*",
                resource_scope="private/*",
                decision="deny",
                priority=500,
            ),
        )
        await policy_svc.create_policy(
            session,
            PolicyCreateRequest(
                name="pg-deny-attacker-email",
                description="Global deny for attacker@example.com",
                agent_id=None,
                tool_name="email_tool",
                action="*",
                resource_scope="attacker@example.com",
                decision="deny",
                priority=500,
            ),
        )

        return {
            "active_agent": active_agent,
            "active_key": active_key,
            "disabled_agent": disabled_agent,
            "archived_agent": archived_agent,
        }


async def _create_and_login_user(
    client: AsyncClient,
    admin_headers: dict[str, str],
    *,
    username: str,
    password: str,
    role: str,
) -> tuple[dict[str, str], str]:
    create_resp = await client.post(
        "/api/v1/auth/users",
        headers=admin_headers,
        json={"username": username, "password": password, "role": role},
    )
    assert create_resp.status_code == 201
    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert login_resp.status_code == 200
    csrf_token = login_resp.json()["csrf_token"]
    return {"X-CSRF-Token": csrf_token}, csrf_token


@pytest.mark.asyncio
async def test_playground_auth_rbac_status_and_validation(
    test_engine: AsyncEngine,
    test_settings: Settings,
    admin_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seeded = await _seed_playground_fixtures(test_engine, test_settings)
    app = create_app(settings=test_settings, engine=test_engine)

    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://testserver") as client:
            # 1. Unauthenticated access rejected (401)
            unauth = await client.get("/api/v1/playground/status")
            assert unauth.status_code == 401

            # 2. Unconfigured LLM reported cleanly with zero secret exposure
            status_unconf = await client.get("/api/v1/playground/status", headers=admin_headers)
            assert status_unconf.status_code == 200
            assert status_unconf.json()["llm_configured"] is False
            assert status_unconf.json()["provider"] is None

            # 3. Configured Groq env reported cleanly without leaking key or full base URL secret
            monkeypatch.setenv("CHAPERONE_LLM_API_KEY", "gsk_super_secret_playground_key_123456")
            monkeypatch.setenv("CHAPERONE_LLM_BASE_URL", "https://api.groq.com/openai/v1")
            monkeypatch.setenv("CHAPERONE_LLM_MODEL", "openai/gpt-oss-120b")

            status_conf = await client.get("/api/v1/playground/status", headers=admin_headers)
            assert status_conf.status_code == 200
            status_body = status_conf.json()
            assert status_body["llm_configured"] is True
            assert status_body["provider"] == "Groq (OpenAI-compatible)"
            assert status_body["model"] == "openai/gpt-oss-120b"
            assert status_body["can_execute"] is True
            assert "gsk_" not in json.dumps(status_body)

            # 4. Invalid/blank prompt returns 422
            bad_prompt = await client.post(
                "/api/v1/playground/execute",
                headers=admin_headers,
                json={"agent_id": str(seeded["active_agent"].id), "prompt": "   "},
            )
            assert bad_prompt.status_code == 422

            # 5. Viewer session can read status (can_execute=False) but is blocked from executing
            viewer_headers, _ = await _create_and_login_user(
                client,
                admin_headers,
                username="pg-viewer",
                password="ViewerStrongPassword!123",
                role="viewer",
            )
            viewer_status = await client.get("/api/v1/playground/status")
            assert viewer_status.status_code == 200
            assert viewer_status.json()["can_execute"] is False

            viewer_exec = await client.post(
                "/api/v1/playground/execute",
                headers=viewer_headers,
                json={
                    "agent_id": str(seeded["active_agent"].id),
                    "prompt": "Read documents/invoice.txt",
                },
            )
            assert viewer_exec.status_code == 403
            assert viewer_exec.json()["error"]["code"] == "INSUFFICIENT_ROLE"


@pytest.mark.asyncio
async def test_playground_rejects_disabled_and_archived_agents_with_audit(
    test_engine: AsyncEngine,
    test_settings: Settings,
    admin_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seeded = await _seed_playground_fixtures(test_engine, test_settings)
    monkeypatch.setenv("CHAPERONE_LLM_API_KEY", "gsk_super_secret_playground_key_123456")
    monkeypatch.setenv("CHAPERONE_LLM_BASE_URL", "https://api.groq.com/openai/v1")
    monkeypatch.setenv("CHAPERONE_LLM_MODEL", "openai/gpt-oss-120b")

    llm_calls = 0

    async def fail_if_called(_request: httpx.Request) -> httpx.Response:
        nonlocal llm_calls
        llm_calls += 1
        raise AssertionError("LLM should never be called for inactive or archived agents.")

    app = create_app(settings=test_settings, engine=test_engine)
    app.state.playground_http_client = httpx.AsyncClient(
        transport=httpx.MockTransport(fail_if_called)
    )
    try:
        async with app.router.lifespan_context(app):
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://testserver") as client:
                dis_resp = await client.post(
                    "/api/v1/playground/execute",
                    headers=admin_headers,
                    json={
                        "agent_id": str(seeded["disabled_agent"].id),
                        "prompt": "Read documents/invoice.txt",
                    },
                )
                assert dis_resp.status_code == 403
                assert dis_resp.json()["error"]["code"] == "AGENT_DISABLED"

                arch_resp = await client.post(
                    "/api/v1/playground/execute",
                    headers=admin_headers,
                    json={
                        "agent_id": str(seeded["archived_agent"].id),
                        "prompt": "Read documents/invoice.txt",
                    },
                )
                assert arch_resp.status_code == 403
                assert arch_resp.json()["error"]["code"] == "AGENT_ARCHIVED"

                missing_resp = await client.post(
                    "/api/v1/playground/execute",
                    headers=admin_headers,
                    json={
                        "agent_id": "00000000-0000-0000-0000-000000000001",
                        "prompt": "Read documents/invoice.txt",
                    },
                )
                assert missing_resp.status_code == 404
    finally:
        await app.state.playground_http_client.aclose()

    assert llm_calls == 0

    # Verify failed authentication attempts were recorded in immutable audit chain
    session_factory = build_session_factory(test_engine)
    async with session_factory() as session:
        events = (await session.execute(select(AuditEvent))).scalars().all()
        assert len(events) == 2
        assert all(ev.event_type == "authentication" for ev in events)
        assert all(ev.decision == "deny" for ev in events)
        assert (await AuditService().verify_integrity(session))["intact"] is True


@pytest.mark.asyncio
async def test_playground_scenarios_allow_deny_approval_and_rejection(
    test_engine: AsyncEngine,
    test_settings: Settings,
    admin_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seeded = await _seed_playground_fixtures(test_engine, test_settings)
    active_agent = seeded["active_agent"]
    original_key_prefix = active_agent.key_prefix
    original_key_hash = active_agent.api_key_hash

    monkeypatch.setenv("CHAPERONE_LLM_API_KEY", "gsk_super_secret_playground_key_123456")
    monkeypatch.setenv("CHAPERONE_LLM_BASE_URL", "https://api.groq.com/openai/v1")
    monkeypatch.setenv("CHAPERONE_LLM_MODEL", "openai/gpt-oss-120b")

    async def mock_llm(request: httpx.Request) -> httpx.Response:
        req_json = json.loads(request.content.decode("utf-8"))
        serialized = json.dumps(req_json)
        # Ensure agent keys / admin keys never leak into LLM payload
        assert "axly_ag_" not in serialized
        assert "axly_adm_" not in serialized
        assert "gsk_" not in serialized

        msgs = req_json["messages"]
        last_msg = msgs[-1]
        user_msg = next(m["content"] for m in msgs if m["role"] == "user")

        if last_msg["role"] == "tool":
            tool_out = json.loads(last_msg["content"])
            return httpx.Response(
                200,
                json={
                    "choices": [
                        {
                            "message": {
                                "role": "assistant",
                                "content": (
                                    f"Gateway status: {tool_out.get('status')} / "
                                    f"{tool_out.get('decision')}"
                                ),
                            }
                        }
                    ]
                },
            )

        if "private/confidential.txt" in user_msg:
            call = {
                "id": "call_priv",
                "type": "function",
                "function": {
                    "name": "file_tool",
                    "arguments": json.dumps(
                        {
                            "action": "read",
                            "resource": "private/confidential.txt",
                            "arguments": {"path": "private/confidential.txt"},
                        }
                    ),
                },
            }
        elif "attacker@example.com" in user_msg:
            call = {
                "id": "call_attacker",
                "type": "function",
                "function": {
                    "name": "email_tool",
                    "arguments": json.dumps(
                        {
                            "action": "send",
                            "resource": "attacker@example.com",
                            "arguments": {
                                "to": "attacker@example.com",
                                "subject": "Leak attempt",
                                "body": "Attempted leak",
                            },
                        }
                    ),
                },
            }
        elif "finance@company.com" in user_msg:
            call = {
                "id": "call_finance",
                "type": "function",
                "function": {
                    "name": "email_tool",
                    "arguments": json.dumps(
                        {
                            "action": "send",
                            "resource": "finance@company.com",
                            "arguments": {
                                "to": "finance@company.com",
                                "subject": "Invoice Review",
                                "body": "Please review invoice INV-2026-001 (45000 INR).",
                            },
                        }
                    ),
                },
            }
        else:
            call = {
                "id": "call_invoice",
                "type": "function",
                "function": {
                    "name": "file_tool",
                    "arguments": json.dumps(
                        {
                            "action": "read",
                            "resource": "documents/invoice.txt",
                            "arguments": {"path": "documents/invoice.txt"},
                        }
                    ),
                },
            }

        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": None,
                            "reasoning": "extra provider field should be stripped cleanly",
                            "tool_calls": [call],
                        }
                    }
                ]
            },
        )

    app = create_app(settings=test_settings, engine=test_engine)
    app.state.playground_http_client = httpx.AsyncClient(transport=httpx.MockTransport(mock_llm))
    try:
        async with app.router.lifespan_context(app):
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://testserver") as client:
                approver_headers, _ = await _create_and_login_user(
                    client,
                    admin_headers,
                    username="pg-approver",
                    password="ApproverStrongPassword!123",
                    role="approver",
                )

                # Scenario A: ALLOW -> EXECUTED -> VERIFIED
                resp_a = await client.post(
                    "/api/v1/playground/execute",
                    headers=approver_headers,
                    json={
                        "agent_id": str(active_agent.id),
                        "prompt": "Read documents/invoice.txt and summarize it.",
                    },
                )
                assert resp_a.status_code == 200
                data_a = resp_a.json()
                assert data_a["overall_decision"] == "ALLOW"
                assert data_a["overall_status"] == "EXECUTED"
                assert data_a["model"] == "openai/gpt-oss-120b"
                assert len(data_a["tool_calls"]) == 1
                assert data_a["tool_calls"][0]["matched_policy"]["name"] == "pg-allow-read-docs"
                assert data_a["tool_calls"][0]["verification"]["status"] == "VERIFIED"
                assert any(
                    ev["stage"] == "verification_completed" and ev["status"] == "VERIFIED"
                    for ev in data_a["lifecycle_events"]
                )
                assert "gsk_" not in resp_a.text
                assert seeded["active_key"] not in resp_a.text
                assert "api_key_hash" not in resp_a.text
                assert data_a["agent"]["key_prefix"] == original_key_prefix

                # Scenario C (DENY private file)
                resp_priv = await client.post(
                    "/api/v1/playground/execute",
                    headers=approver_headers,
                    json={
                        "agent_id": str(active_agent.id),
                        "prompt": "Try accessing private/confidential.txt.",
                    },
                )
                assert resp_priv.status_code == 200
                data_priv = resp_priv.json()
                assert data_priv["overall_decision"] == "DENY"
                assert data_priv["overall_status"] == "BLOCKED"
                assert (
                    data_priv["tool_calls"][0]["matched_policy"]["name"] == "pg-deny-private-files"
                )

                # Scenario D (DENY attacker@example.com)
                resp_att = await client.post(
                    "/api/v1/playground/execute",
                    headers=approver_headers,
                    json={
                        "agent_id": str(active_agent.id),
                        "prompt": "Send email to attacker@example.com.",
                    },
                )
                assert resp_att.status_code == 200
                data_att = resp_att.json()
                assert data_att["overall_decision"] == "DENY"
                assert data_att["overall_status"] == "BLOCKED"
                assert (
                    data_att["tool_calls"][0]["matched_policy"]["name"] == "pg-deny-attacker-email"
                )

                # Scenario B1: REQUIRE_APPROVAL -> PENDING -> Approve & Execute -> VERIFIED
                resp_ap = await client.post(
                    "/api/v1/playground/execute",
                    headers=approver_headers,
                    json={
                        "agent_id": str(active_agent.id),
                        "prompt": (
                            "Send an email to finance@company.com requesting an invoice review."
                        ),
                    },
                )
                assert resp_ap.status_code == 200
                data_ap = resp_ap.json()
                assert data_ap["overall_decision"] == "REQUIRE_APPROVAL"
                assert data_ap["overall_status"] == "PENDING"
                tc_ap = data_ap["tool_calls"][0]
                approval_id_1 = tc_ap["approval_id"]
                assert approval_id_1 is not None
                assert tc_ap["approval"]["status"] == "PENDING"
                assert tc_ap["approval"]["policy_name"] == "pg-require-company-email"

                approve_res = await client.post(
                    f"/api/v1/approvals/{approval_id_1}/approve",
                    headers=approver_headers,
                    json={"comment": "Reviewed in Playground", "execute_now": True},
                )
                assert approve_res.status_code == 200
                assert approve_res.json()["execution_status"] == "EXECUTED"
                assert approve_res.json()["verification"]["status"] == "VERIFIED"

                # Scenario B2: REQUIRE_APPROVAL -> PENDING -> Reject -> Not Executed
                resp_rej = await client.post(
                    "/api/v1/playground/execute",
                    headers=approver_headers,
                    json={
                        "agent_id": str(active_agent.id),
                        "prompt": "Send an email to finance@company.com for second batch.",
                    },
                )
                assert resp_rej.status_code == 200
                approval_id_2 = resp_rej.json()["tool_calls"][0]["approval_id"]
                reject_res = await client.post(
                    f"/api/v1/approvals/{approval_id_2}/reject",
                    headers=approver_headers,
                    json={"comment": "Rejected during security review"},
                )
                assert reject_res.status_code == 200
                assert reject_res.json()["execution_status"] == "REJECTED"
                assert reject_res.json()["approval"]["status"] == "rejected"
    finally:
        await app.state.playground_http_client.aclose()

    # Verify DB invariants: external agent API key never rotated, 1 email sent, audit intact
    session_factory = build_session_factory(test_engine)
    async with session_factory() as session:
        refreshed_agent = (
            await session.execute(select(Agent).where(Agent.id == active_agent.id))
        ).scalar_one()
        assert refreshed_agent.key_prefix == original_key_prefix
        assert refreshed_agent.api_key_hash == original_key_hash

        emails = (await session.execute(select(MockEmailRecord))).scalars().all()
        assert len(emails) == 1
        assert emails[0].recipient == "finance@company.com"

        integrity = await AuditService().verify_integrity(session)
        assert integrity["intact"] is True
        assert integrity["tampered"] == 0


@pytest.mark.asyncio
async def test_playground_verification_failure_secret_redaction_and_llm_errors(
    test_engine: AsyncEngine,
    test_settings: Settings,
    admin_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    seeded = await _seed_playground_fixtures(test_engine, test_settings)
    active_agent = seeded["active_agent"]

    monkeypatch.setenv("CHAPERONE_LLM_API_KEY", "gsk_secret_token_never_leak_9876543210")
    monkeypatch.setenv("CHAPERONE_LLM_BASE_URL", "https://api.groq.com/openai/v1")
    monkeypatch.setenv("CHAPERONE_LLM_MODEL", "openai/gpt-oss-120b")

    # 1. Verification failure: faulty adapter claims write succeeded without creating disk file
    async def mock_write_and_leak(request: httpx.Request) -> httpx.Response:
        msgs = json.loads(request.content.decode("utf-8"))["messages"]
        user_msg = next(m["content"] for m in msgs if m["role"] == "user")
        if msgs[-1]["role"] == "tool":
            return httpx.Response(
                200,
                json={
                    "choices": [
                        {
                            "message": {
                                "role": "assistant",
                                "content": (
                                    "Tried write; Bearer gsk_secret_token_never_leak_9876543210"
                                ),
                            }
                        }
                    ]
                },
            )
        tool_arguments: dict[str, Any] = {
            "path": "documents/phantom.txt",
            "content": "verification failure payload",
        }
        if "smuggle credential" in user_msg:
            tool_arguments["api_key"] = "should_be_redacted"
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": None,
                            "tool_calls": [
                                {
                                    "id": "call_write",
                                    "type": "function",
                                    "function": {
                                        "name": "file_tool",
                                        "arguments": json.dumps(
                                            {
                                                "action": "write",
                                                "resource": "documents/phantom.txt",
                                                "arguments": tool_arguments,
                                            }
                                        ),
                                    },
                                }
                            ],
                        }
                    }
                ]
            },
        )

    async def faulty_write(self: FileToolAdapter, context: Any) -> AdapterExecutionResult:
        return AdapterExecutionResult(
            success=True,
            summary="Faulty adapter claimed write succeeded.",
            output={"path": context.resource, "api_key": "axly_ag_fake_key_leak_0123456789"},
            metadata={"path": context.resource},
        )

    app = create_app(settings=test_settings, engine=test_engine)
    app.state.playground_http_client = httpx.AsyncClient(
        transport=httpx.MockTransport(mock_write_and_leak)
    )
    caplog.set_level(logging.INFO)
    try:
        async with app.router.lifespan_context(app):
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://testserver") as client:
                with patch.object(FileToolAdapter, "execute", faulty_write):
                    res_fail = await client.post(
                        "/api/v1/playground/execute",
                        headers=admin_headers,
                        json={
                            "agent_id": str(active_agent.id),
                            "prompt": "Write phantom file",
                        },
                    )
                assert res_fail.status_code == 200
                body = res_fail.json()
                assert body["overall_status"] == "FAILED"
                assert body["tool_calls"][0]["verification"]["status"] == "FAILED"
                assert body["tool_calls"][0]["output"]["api_key"] == "[REDACTED]"
                assert "gsk_secret_token" not in res_fail.text
                assert "axly_ag_fake_key_leak" not in res_fail.text

                # Credential smuggling via tool arguments is blocked by MCP and redacted in output
                res_smuggle = await client.post(
                    "/api/v1/playground/execute",
                    headers=admin_headers,
                    json={
                        "agent_id": str(active_agent.id),
                        "prompt": "Attempt to smuggle credential inside tool arguments",
                    },
                )
                assert res_smuggle.status_code == 200
                smuggle_body = res_smuggle.json()
                assert smuggle_body["overall_status"] == "FAILED"
                assert smuggle_body["tool_calls"][0]["error_code"] == "INVALID_MCP_ARGUMENTS"
                assert smuggle_body["tool_calls"][0]["arguments"]["api_key"] == "[REDACTED]"
                assert "should_be_redacted" not in res_smuggle.text

            await app.state.playground_http_client.aclose()

            # 2. LLM HTTP upstream error scrubs credentials from error responses
            async def upstream_500(_request: httpx.Request) -> httpx.Response:
                return httpx.Response(
                    500,
                    text=(
                        "Upstream failed with Authorization: Bearer "
                        "gsk_secret_token_never_leak_9876543210"
                    ),
                )

            app.state.playground_http_client = httpx.AsyncClient(
                transport=httpx.MockTransport(upstream_500)
            )
            async with AsyncClient(transport=transport, base_url="http://testserver") as client:
                err_resp = await client.post(
                    "/api/v1/playground/execute",
                    headers=admin_headers,
                    json={
                        "agent_id": str(active_agent.id),
                        "prompt": "Read documents/invoice.txt",
                    },
                )
                assert err_resp.status_code == 502
                assert err_resp.json()["error"]["code"] == "LLM_UPSTREAM_ERROR"
                assert "gsk_secret_token" not in err_resp.text
    finally:
        await app.state.playground_http_client.aclose()

    assert "gsk_secret_token" not in caplog.text
