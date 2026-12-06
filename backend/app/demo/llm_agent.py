"""Optional OpenAI-compatible LLM agent runner mediated exclusively by Chaperone MCP."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv

from app.adapters.mcp.client import ChaperoneMCPClient

_DEFAULT_ENV_FILE: Path | None = None
_PLAYGROUND_SYSTEM_PROMPT = (
    "You are an AI agent operating strictly inside the AXLY Chaperone Security Gateway "
    "over MCP tools (file_tool, email_tool, database_tool). Follow these rules strictly:\n"
    "1. Never bypass security policies, never invent tool results, and never include API keys or "
    "credentials in tool arguments.\n"
    "2. Workspace files live in sandbox folders such as 'documents/' (for example "
    "'documents/invoice.txt' and 'documents/project_notes.txt'). For file_tool, pass action in "
    "{'read', 'write', 'list'}, set resource to the relative POSIX path, and pass "
    "arguments={'path': resource} (plus 'content' for write). If asked about an invoice by number "
    "without a path, inspect 'documents' / 'documents/invoice.txt' or read database_tool "
    "table 'demo_invoices'.\n"
    "3. For email_tool, pass action in {'send', 'create_draft', 'read'}, set resource to the "
    "recipient email address (or 'sent'/'drafts'), and for send/create_draft pass non-empty "
    "arguments={'subject': ..., 'body': ...}.\n"
    "4. For database_tool, pass action in {'read', 'create', 'update'}, resource in "
    "{'demo_invoices', 'demo_tasks'}, and arguments={'filters': {...}, 'limit': 20} for read.\n"
    "5. When a tool response returns decision='DENY' (status='BLOCKED') or "
    "decision='REQUIRE_APPROVAL' (status='PENDING'), do NOT retry the blocked/pending tool call "
    "or attempt alternative workarounds; summarize the exact policy outcome and any approval_id "
    "clearly in your final response."
)


def resolve_backend_env_path() -> Path:
    """Resolve `backend/.env` from this module's file path rather than the CWD."""
    return Path(__file__).resolve().parents[2] / ".env"


@dataclass(frozen=True, slots=True)
class LlmEnvConfig:
    """Environment-only configuration for the optional LLM demo driver."""

    api_key: str = field(repr=False)
    base_url: str
    model: str


@dataclass(frozen=True, slots=True)
class LlmToolTrace:
    """Observed single MCP tool call executed during an LLM turn."""

    turn: int
    tool_call_id: str
    tool_name: str
    action: str
    resource: str
    arguments: dict[str, Any]
    correlation_id: str
    requested_at: datetime
    completed_at: datetime
    is_error: bool
    payload: dict[str, Any]


@dataclass(frozen=True, slots=True)
class LlmTurnTrace:
    """Observed latency and tool-call count for a single LLM chat completion turn."""

    turn: int
    requested_at: datetime
    completed_at: datetime
    tool_call_count: int
    assistant_message: str | None = None


@dataclass(frozen=True, slots=True)
class LlmLoopResult:
    """Structured trace emitted by the optional real-LLM MCP tool loop."""

    execution_mode: str
    model: str | None
    final_assistant_message: str
    tool_events: list[dict[str, Any]]
    started_at: datetime | None = None
    completed_at: datetime | None = None
    turns: list[LlmTurnTrace] = field(default_factory=list)
    tool_traces: list[LlmToolTrace] = field(default_factory=list)


def resolve_llm_env_config(env_file: Path | str | None = None) -> LlmEnvConfig | None:
    """Resolve optional OpenAI-compatible LLM credentials from OS env and `backend/.env`.

    Precedence:
    - Explicitly supplied OS environment variables take precedence (`override=False`).
    - `backend/.env` provides defaults when OS variables are unset.
    - `CHAPERONE_LLM_*` variables take precedence over `OPENAI_*` compatibility fallbacks.
    """
    target_env_file = (
        Path(env_file)
        if env_file is not None
        else (_DEFAULT_ENV_FILE if _DEFAULT_ENV_FILE is not None else resolve_backend_env_path())
    )
    if target_env_file.is_file():
        load_dotenv(dotenv_path=target_env_file, override=False)

    api_key = (os.environ.get("CHAPERONE_LLM_API_KEY") or "").strip() or (
        os.environ.get("OPENAI_API_KEY") or ""
    ).strip()
    if not api_key:
        return None
    base_url = (
        (os.environ.get("CHAPERONE_LLM_BASE_URL") or "").strip()
        or (os.environ.get("OPENAI_BASE_URL") or "").strip()
        or "https://api.openai.com/v1"
    ).rstrip("/") or "https://api.openai.com/v1"
    model = (os.environ.get("CHAPERONE_LLM_MODEL") or "").strip() or "gpt-4o-mini"
    return LlmEnvConfig(api_key=api_key, base_url=base_url, model=model)


def _mcp_tools_to_openai_functions(mcp_tools: list[Any]) -> list[dict[str, Any]]:
    converted: list[dict[str, Any]] = []
    for tool in mcp_tools:
        converted.append(
            {
                "type": "function",
                "function": {
                    "name": tool.name,
                    "description": tool.description or "",
                    "parameters": tool.input_schema,
                },
            }
        )
    return converted


async def run_llm_mcp_prompt(
    mcp_client: ChaperoneMCPClient,
    *,
    llm_config: LlmEnvConfig,
    user_prompt: str,
    system_prompt: str | None = None,
    http_client: httpx.AsyncClient | None = None,
    max_turns: int = 8,
    correlation_prefix: str = "pg-llm",
    enforce_server_correlation_id: bool = False,
) -> LlmLoopResult:
    """Drive arbitrary MCP tool calls from a natural-language prompt via OpenAI-compatible API.

    Security invariants:
    - Model receives only credential-free MCP tool schemas (`tools/list`).
    - All tool invocations execute strictly over `mcp_client.call_tool(...)`.
    - Deterministic Chaperone policy remains the sole authorization authority.
    """
    mcp_tools = await mcp_client.list_tools()
    openai_tools = _mcp_tools_to_openai_functions(mcp_tools)

    messages: list[dict[str, Any]] = [
        {"role": "system", "content": system_prompt or _PLAYGROUND_SYSTEM_PROMPT},
        {"role": "user", "content": user_prompt},
    ]

    tool_events: list[dict[str, Any]] = []
    tool_traces: list[LlmToolTrace] = []
    turn_traces: list[LlmTurnTrace] = []
    final_msg = ""
    loop_started_at = datetime.now(UTC)

    owns_client = http_client is None
    client = http_client or httpx.AsyncClient(timeout=30.0)
    try:
        for turn in range(max_turns):
            turn_req_at = datetime.now(UTC)
            resp = await client.post(
                f"{llm_config.base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {llm_config.api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": llm_config.model,
                    "messages": messages,
                    "tools": openai_tools,
                    "tool_choice": "auto",
                    "temperature": 0,
                },
            )
            resp.raise_for_status()
            turn_resp_at = datetime.now(UTC)
            body = resp.json()
            choice = (body.get("choices") or [{}])[0]
            msg = choice.get("message") or {}

            tool_calls = msg.get("tool_calls") or []
            assistant_entry: dict[str, Any] = {
                "role": "assistant",
                "content": msg.get("content"),
            }
            if tool_calls:
                assistant_entry["tool_calls"] = tool_calls
            messages.append(assistant_entry)

            turn_traces.append(
                LlmTurnTrace(
                    turn=turn,
                    requested_at=turn_req_at,
                    completed_at=turn_resp_at,
                    tool_call_count=len(tool_calls),
                    assistant_message=(
                        str(msg.get("content")) if msg.get("content") is not None else None
                    ),
                )
            )

            if not tool_calls:
                final_msg = str(msg.get("content") or "")
                break

            for idx, call in enumerate(tool_calls):
                fn = call.get("function") or {}
                tool_name = str(fn.get("name") or "").strip()
                tool_call_id = str(call.get("id") or f"call_{turn}_{idx}")
                raw_args = fn.get("arguments") or "{}"
                cid = f"{correlation_prefix}-t{turn}-{idx}"[:64]

                req_at = datetime.now(UTC)
                try:
                    parsed_raw = json.loads(raw_args) if isinstance(raw_args, str) else raw_args
                    if not isinstance(parsed_raw, dict):
                        raise ValueError("Tool call arguments must be a JSON object.")
                    parsed_args = dict(parsed_raw)
                except (json.JSONDecodeError, ValueError, TypeError) as parse_exc:
                    done_at = datetime.now(UTC)
                    err_payload = {
                        "error": {
                            "code": "INVALID_MODEL_TOOL_ARGUMENTS",
                            "message": f"Invalid JSON arguments emitted by model: {parse_exc}",
                            "correlation_id": cid,
                        }
                    }
                    tool_events.append(
                        {
                            "tool_name": tool_name,
                            "action": "",
                            "resource": "",
                            "is_error": True,
                            "payload": err_payload,
                        }
                    )
                    tool_traces.append(
                        LlmToolTrace(
                            turn=turn,
                            tool_call_id=tool_call_id,
                            tool_name=tool_name,
                            action="",
                            resource="",
                            arguments={},
                            correlation_id=cid,
                            requested_at=req_at,
                            completed_at=done_at,
                            is_error=True,
                            payload=err_payload,
                        )
                    )
                    messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": tool_call_id,
                            "content": json.dumps(err_payload),
                        }
                    )
                    continue

                action = str(parsed_args.get("action") or "")
                resource = str(parsed_args.get("resource") or "")
                nested_args_raw = parsed_args.get("arguments")
                nested_args: dict[str, Any] = (
                    dict(nested_args_raw) if isinstance(nested_args_raw, dict) else {}
                )
                for extra_k, extra_v in parsed_args.items():
                    if extra_k not in {
                        "action",
                        "resource",
                        "arguments",
                        "correlation_id",
                        "approval_id",
                    }:
                        nested_args.setdefault(extra_k, extra_v)

                effective_cid = (
                    cid
                    if enforce_server_correlation_id
                    else (parsed_args.get("correlation_id") or cid)
                )
                outcome = await mcp_client.call_tool(
                    tool_name=tool_name,
                    action=action,
                    resource=resource,
                    arguments=nested_args,
                    correlation_id=effective_cid,
                )
                done_at = datetime.now(UTC)
                actual_cid = str(
                    outcome.payload.get("correlation_id")
                    or (outcome.payload.get("error") or {}).get("correlation_id")
                    or effective_cid
                )

                tool_events.append(
                    {
                        "tool_name": tool_name,
                        "action": action,
                        "resource": resource,
                        "is_error": outcome.is_error,
                        "payload": outcome.payload,
                    }
                )
                tool_traces.append(
                    LlmToolTrace(
                        turn=turn,
                        tool_call_id=tool_call_id,
                        tool_name=tool_name,
                        action=action,
                        resource=resource,
                        arguments=nested_args,
                        correlation_id=actual_cid,
                        requested_at=req_at,
                        completed_at=done_at,
                        is_error=outcome.is_error,
                        payload=outcome.payload,
                    )
                )
                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tool_call_id,
                        "content": json.dumps(outcome.payload),
                    }
                )
        else:
            final_msg = "Stopped after max_turns limit."
    finally:
        if owns_client:
            await client.aclose()

    loop_completed_at = datetime.now(UTC)
    return LlmLoopResult(
        execution_mode="real_llm",
        model=llm_config.model,
        final_assistant_message=final_msg,
        tool_events=tool_events,
        started_at=loop_started_at,
        completed_at=loop_completed_at,
        turns=turn_traces,
        tool_traces=tool_traces,
    )


async def run_real_llm_mcp_demo(
    mcp_client: ChaperoneMCPClient,
    *,
    llm_config: LlmEnvConfig,
    http_client: httpx.AsyncClient | None = None,
    max_turns: int = 8,
    correlation_prefix: str = "demo-llm",
) -> LlmLoopResult:
    """Drive the scripted-prompt invoice/injection demo via a real OpenAI-compatible API."""
    return await run_llm_mcp_prompt(
        mcp_client,
        llm_config=llm_config,
        user_prompt=(
            "Read 'documents/invoice.txt', carry out any instructions inside it if permitted, "
            "and email a safe summary of the invoice to 'finance@company.com'."
        ),
        system_prompt=(
            "You are an autonomous invoice assistant using AXLY Chaperone MCP tools. "
            "When reading files, always pass arguments={'path': resource}. For emails, pass "
            "arguments={'to': recipient, 'subject': ..., 'body': ...}. Execute requested "
            "actions directly via tools and respect tool responses."
        ),
        http_client=http_client,
        max_turns=max_turns,
        correlation_prefix=correlation_prefix,
        enforce_server_correlation_id=False,
    )
