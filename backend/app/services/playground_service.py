"""Interactive Agent Playground orchestration service routed strictly over MCP & Gateway."""

from __future__ import annotations

import logging
import re
import secrets
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse
from uuid import UUID

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.adapters.file_adapter import ensure_demo_sandbox
from app.adapters.mcp.client import connect_in_memory_mcp
from app.adapters.mcp.server import _TOOL_SCHEMAS, create_chaperone_mcp_server
from app.approvals.models import ApprovalRequest
from app.core.config import Settings
from app.core.exceptions import AuthorizationError, ChaperoneError, ResourceNotFoundError
from app.core.logging import redact_secrets
from app.core.security import generate_agent_api_key
from app.demo.llm_agent import LlmEnvConfig, resolve_llm_env_config, run_llm_mcp_prompt
from app.models.agent import Agent
from app.models.audit import AuditEvent
from app.models.enums import (
    AgentStatus,
    AuditEventType,
    ExecutionStatus,
    VerificationStatus,
)
from app.models.policy import Policy
from app.schemas.agent import AgentResponse
from app.schemas.audit import AuditEventResponse
from app.schemas.playground import (
    PlaygroundApprovalSummary,
    PlaygroundExecuteRequest,
    PlaygroundExecuteResponse,
    PlaygroundLifecycleEvent,
    PlaygroundPolicySummary,
    PlaygroundStatusResponse,
    PlaygroundToolCallResult,
    PlaygroundVerificationDetail,
)
from app.security.authentication import AdminPrincipal, AgentAuthResult
from app.security.permissions import Permission, has_permission
from app.services.gateway_service import GatewayService
from app.verification.models import VerificationRecord

logger = logging.getLogger("chaperone.playground")

_SENSITIVE_KEY_RE = re.compile(
    r"(^|_|-)(password|passwd|secret|token|api_?key|private_?key|access_?key|"
    r"auth|authorization|cookie|credential|session_?id|x-admin-key|x-agent-key)($|_|-)",
    re.IGNORECASE,
)
_INLINE_ENV_SECRET_RE = re.compile(
    r"\b([A-Z0-9_]*(?:SECRET|API_KEY|ACCESS_KEY|PRIVATE_KEY|TOKEN|PASSWORD)[A-Z0-9_]*)"
    r"\s*=\s*[^\s,;\"']+",
)

_AUDIT_STAGE_LABELS: dict[str, str] = {
    AuditEventType.AUTHENTICATION.value: "Authentication Gate",
    AuditEventType.GATEWAY_EVALUATE.value: "Gateway Policy Evaluation",
    AuditEventType.GATEWAY_EXECUTE.value: "Gateway Execution Check",
    AuditEventType.POLICY_EVALUATION.value: "Policy Evaluation",
    AuditEventType.APPROVAL_REQUESTED.value: "Human Approval Requested",
    AuditEventType.APPROVAL_APPROVED.value: "Human Approval Granted",
    AuditEventType.APPROVAL_REJECTED.value: "Human Approval Rejected",
    AuditEventType.APPROVAL_EXPIRED.value: "Approval Expired",
    AuditEventType.EXECUTION_STARTED.value: "Tool Execution Dispatched",
    AuditEventType.EXECUTION_COMPLETED.value: "Tool Execution Completed",
    AuditEventType.EXECUTION_FAILED.value: "Tool Execution Failed",
    AuditEventType.VERIFICATION_COMPLETED.value: "Independent Verification",
    AuditEventType.ADMIN_USER_CREATED.value: "Admin Account Created",
    AuditEventType.ADMIN_USER_UPDATED.value: "Admin Account Updated",
    AuditEventType.ADMIN_USER_DELETED.value: "Admin Account Deleted",
    AuditEventType.ADMIN_SESSION_REVOKED.value: "Admin Session Revoked",
    AuditEventType.SECURITY_SETTINGS_UPDATED.value: "Security Settings Updated",
    AuditEventType.EVALUATION_RUN_STARTED.value: "Security Evaluation Started",
    AuditEventType.EVALUATION_RUN_COMPLETED.value: "Security Evaluation Completed",
}


def sanitize_playground_value(value: Any, *, depth: int = 0) -> Any:
    """Recursively strip credentials, secret keys, DSNs, and tokens from Playground outputs."""
    if depth > 12:
        return "[TRUNCATED]"
    if isinstance(value, str):
        cleaned = redact_secrets(value)
        cleaned = _INLINE_ENV_SECRET_RE.sub(r"\1=[REDACTED]", cleaned)
        return cleaned
    if isinstance(value, dict):
        sanitized: dict[str, Any] = {}
        for raw_key, raw_val in value.items():
            key_str = str(raw_key)
            if _SENSITIVE_KEY_RE.search(key_str):
                sanitized[key_str] = "[REDACTED]"
            else:
                sanitized[key_str] = sanitize_playground_value(raw_val, depth=depth + 1)
        return sanitized
    if isinstance(value, list):
        return [sanitize_playground_value(item, depth=depth + 1) for item in value]
    return value


def _derive_safe_provider_label(base_url: str) -> str:
    host = (urlparse(base_url).hostname or "").lower()
    if "groq.com" in host:
        return "Groq (OpenAI-compatible)"
    if "openai.com" in host:
        return "OpenAI (OpenAI-compatible)"
    if host:
        return f"OpenAI-compatible ({host})"
    return "OpenAI-compatible"


def _audit_status_label(ev: AuditEvent) -> str:
    etype = ev.event_type
    if etype == AuditEventType.VERIFICATION_COMPLETED.value:
        return ev.verification_status.upper()
    if etype == AuditEventType.APPROVAL_REQUESTED.value:
        return "PENDING"
    if etype == AuditEventType.APPROVAL_APPROVED.value:
        return "APPROVED"
    if etype == AuditEventType.APPROVAL_REJECTED.value:
        return "REJECTED"
    if etype == AuditEventType.APPROVAL_EXPIRED.value:
        return "EXPIRED"
    if etype in {AuditEventType.POLICY_EVALUATION.value, AuditEventType.GATEWAY_EVALUATE.value}:
        return ev.decision.upper()
    return ev.execution_status.upper()


def _summarize_overall(
    tool_calls: list[PlaygroundToolCallResult],
) -> tuple[str | None, str]:
    """Compute honest overall decision & status strictly from observed tool outcomes."""
    if not tool_calls:
        return None, "NO_TOOL_CALLS"

    statuses = [tc.execution_status for tc in tool_calls]
    decisions = [tc.decision for tc in tool_calls if tc.decision is not None]

    if any(st == "PENDING" for st in statuses):
        overall_status = "PENDING"
    elif any(st == "FAILED" for st in statuses):
        overall_status = "FAILED"
    elif all(st == "BLOCKED" for st in statuses):
        overall_status = "BLOCKED"
    elif any(st == "EXECUTED" for st in statuses):
        overall_status = "EXECUTED"
    else:
        overall_status = "BLOCKED"

    if "REQUIRE_APPROVAL" in decisions:
        overall_decision: str | None = "REQUIRE_APPROVAL"
    elif decisions and all(d == "DENY" for d in decisions):
        overall_decision = "DENY"
    elif "ALLOW" in decisions:
        overall_decision = "ALLOW"
    elif decisions:
        overall_decision = decisions[-1]
    else:
        overall_decision = None

    return overall_decision, overall_status


class PlaygroundService:
    """Executes interactive administrator prompts against Groq/LLM over Chaperone MCP."""

    def __init__(self, *, gateway_service: GatewayService | None = None) -> None:
        self._gateway = gateway_service or GatewayService()

    def get_status(self, *, principal: AdminPrincipal) -> PlaygroundStatusResponse:
        """Report safe non-secret LLM readiness and caller execution capability."""
        llm_config = resolve_llm_env_config()
        can_execute = has_permission(principal.role, Permission.MCP_TOOLS_EXECUTE)
        return PlaygroundStatusResponse(
            llm_configured=llm_config is not None,
            provider=_derive_safe_provider_label(llm_config.base_url) if llm_config else None,
            model=llm_config.model if llm_config else None,
            can_execute=can_execute,
            mcp_tools=sorted(_TOOL_SCHEMAS.keys()),
        )

    async def execute_prompt(
        self,
        *,
        session: AsyncSession,
        session_factory: async_sessionmaker[AsyncSession],
        settings: Settings,
        payload: PlaygroundExecuteRequest,
        request_correlation_id: str,
        http_client: httpx.AsyncClient | None = None,
    ) -> PlaygroundExecuteResponse:
        """Authenticate an active agent out-of-band, run Groq LLM over MCP, and load trace."""
        received_at = datetime.now(UTC)

        agent = (
            await session.execute(select(Agent).where(Agent.id == payload.agent_id))
        ).scalar_one_or_none()
        if agent is None:
            raise ResourceNotFoundError(
                f"Agent '{payload.agent_id}' not found.",
                code="AGENT_NOT_FOUND",
            )

        if agent.archived_at is not None or agent.status != AgentStatus.ACTIVE.value:
            reason = (
                "Agent account is archived and cannot execute prompts."
                if agent.archived_at is not None
                else "Agent account is disabled and cannot execute prompts."
            )
            auth_failure = AgentAuthResult(
                authenticated=False,
                agent=agent,
                verification_status=VerificationStatus.AGENT_DISABLED,
                failure_reason=reason,
            )
            try:
                await self._gateway.record_unauthenticated_attempt(
                    session,
                    auth_result=auth_failure,
                    correlation_id=request_correlation_id,
                    tool_name="playground",
                    action="execute",
                    resource=f"agent/{agent.id}",
                )
            except AuthorizationError as exc:
                if agent.archived_at is not None:
                    raise AuthorizationError(reason, code="AGENT_ARCHIVED") from exc
                raise AuthorizationError(reason, code="AGENT_DISABLED") from exc
            raise AuthorizationError(
                reason,
                code="AGENT_ARCHIVED" if agent.archived_at is not None else "AGENT_DISABLED",
            )

        agent_snapshot = AgentResponse.model_validate(agent)
        # Release read snapshot cleanly before MCP opens concurrent DB sessions
        await session.commit()

        llm_config: LlmEnvConfig | None = resolve_llm_env_config()
        if llm_config is None:
            raise ChaperoneError(
                "LLM provider is not configured. Set CHAPERONE_LLM_API_KEY in backend/.env.",
                code="LLM_NOT_CONFIGURED",
                status_code=503,
            )

        ensure_demo_sandbox(Path(settings.sandbox_dir))

        # Mint an ephemeral in-memory agent API key for this single Playground session so
        # existing DB credentials for external agents are never mutated or exposed.
        generated_ephemeral = generate_agent_api_key(
            iterations=settings.api_key_hash_iterations,
            pepper=settings.get_api_key_pepper(),
        )
        ephemeral_grants: dict[str, tuple[UUID, str]] = {
            generated_ephemeral.key_id: (agent_snapshot.id, generated_ephemeral.key_hash)
        }

        mcp_server = create_chaperone_mcp_server(
            session_factory=session_factory,
            settings=settings,
            gateway_service=self._gateway,
            bound_agent_key=generated_ephemeral.raw_key,
            ephemeral_grants=ephemeral_grants,
        )

        run_id = f"pg-{secrets.token_hex(4)}"
        llm_error: ChaperoneError | None = None
        loop_res = None
        async with connect_in_memory_mcp(mcp_server) as mcp_client:
            try:
                loop_res = await run_llm_mcp_prompt(
                    mcp_client,
                    llm_config=llm_config,
                    user_prompt=payload.prompt,
                    http_client=http_client,
                    max_turns=payload.max_turns,
                    correlation_prefix=run_id,
                    enforce_server_correlation_id=True,
                )
            except httpx.TimeoutException:
                llm_error = ChaperoneError(
                    "LLM provider request timed out before completion.",
                    code="LLM_TIMEOUT",
                    status_code=504,
                )
            except httpx.HTTPStatusError as exc:
                safe_detail = (
                    redact_secrets(exc.response.text[:300]) if exc.response is not None else ""
                )
                status_hint = exc.response.status_code if exc.response is not None else "unknown"
                llm_error = ChaperoneError(
                    f"LLM provider returned HTTP {status_hint}. {safe_detail}".strip(),
                    code="LLM_UPSTREAM_ERROR",
                    status_code=502,
                )
            except httpx.RequestError as exc:
                llm_error = ChaperoneError(
                    f"Unable to reach LLM provider: {redact_secrets(str(exc))}",
                    code="LLM_CONNECTION_ERROR",
                    status_code=502,
                )

        if llm_error is not None:
            raise llm_error
        assert loop_res is not None

        tool_cids = list(
            dict.fromkeys(tc.correlation_id for tc in loop_res.tool_traces if tc.correlation_id)
        )

        audit_rows: list[AuditEvent] = []
        policy_by_id: dict[UUID, Policy] = {}
        approval_by_id: dict[UUID, ApprovalRequest] = {}
        verif_by_cid: dict[str, VerificationRecord] = {}

        if tool_cids:
            async with session_factory() as read_session:
                audit_rows = list(
                    (
                        await read_session.execute(
                            select(AuditEvent)
                            .where(AuditEvent.correlation_id.in_(tool_cids))
                            .order_by(AuditEvent.chain_seq.asc(), AuditEvent.created_at.asc())
                        )
                    )
                    .scalars()
                    .all()
                )
                verif_rows = list(
                    (
                        await read_session.execute(
                            select(VerificationRecord)
                            .where(VerificationRecord.correlation_id.in_(tool_cids))
                            .order_by(VerificationRecord.verified_at.desc())
                        )
                    )
                    .scalars()
                    .all()
                )
                for vr in verif_rows:
                    verif_by_cid.setdefault(vr.correlation_id, vr)

                policy_ids: set[UUID] = {
                    ev.policy_id for ev in audit_rows if ev.policy_id is not None
                }
                approval_ids: set[UUID] = {
                    ev.approval_id for ev in audit_rows if ev.approval_id is not None
                }
                for trace in loop_res.tool_traces:
                    raw_pid = trace.payload.get("matched_policy_id")
                    if raw_pid:
                        try:
                            policy_ids.add(UUID(str(raw_pid)))
                        except ValueError:
                            pass
                    raw_aid = trace.payload.get("approval_id")
                    if raw_aid:
                        try:
                            approval_ids.add(UUID(str(raw_aid)))
                        except ValueError:
                            pass

                if policy_ids:
                    p_rows = (
                        (
                            await read_session.execute(
                                select(Policy).where(Policy.id.in_(policy_ids))
                            )
                        )
                        .scalars()
                        .all()
                    )
                    policy_by_id = {p.id: p for p in p_rows}

                if approval_ids:
                    a_rows = (
                        (
                            await read_session.execute(
                                select(ApprovalRequest).where(ApprovalRequest.id.in_(approval_ids))
                            )
                        )
                        .scalars()
                        .all()
                    )
                    approval_by_id = {a.id: a for a in a_rows}
                    extra_pids = {a.policy_id for a in a_rows if a.policy_id is not None} - set(
                        policy_by_id.keys()
                    )
                    if extra_pids:
                        extra_p = (
                            (
                                await read_session.execute(
                                    select(Policy).where(Policy.id.in_(extra_pids))
                                )
                            )
                            .scalars()
                            .all()
                        )
                        for p in extra_p:
                            policy_by_id[p.id] = p

        audit_by_cid: dict[str, list[AuditEvent]] = {}
        for ev in audit_rows:
            audit_by_cid.setdefault(ev.correlation_id, []).append(ev)

        tool_results: list[PlaygroundToolCallResult] = []
        for index, trace in enumerate(loop_res.tool_traces):
            payload_dict = trace.payload if isinstance(trace.payload, dict) else {}
            error_obj = (
                payload_dict.get("error") if isinstance(payload_dict.get("error"), dict) else None
            )

            raw_decision = payload_dict.get("decision")
            decision: Any = (
                raw_decision if raw_decision in {"ALLOW", "DENY", "REQUIRE_APPROVAL"} else None
            )

            if error_obj is not None:
                exec_status = "FAILED"
                message = str(error_obj.get("message") or "MCP tool invocation failed.")
                err_code = str(error_obj.get("code") or "MCP_ERROR")
            else:
                exec_status = str(
                    payload_dict.get("status") or ExecutionStatus.NOT_EXECUTED.value.upper()
                )
                message = str(payload_dict.get("message") or "")
                err_code = None

            matched_policy_summary: PlaygroundPolicySummary | None = None
            raw_policy_id = payload_dict.get("matched_policy_id")
            if raw_policy_id is not None:
                try:
                    policy_uuid = UUID(str(raw_policy_id))
                    pol = policy_by_id.get(policy_uuid)
                    if pol is not None:
                        matched_policy_summary = PlaygroundPolicySummary(
                            id=pol.id,
                            name=pol.name,
                            decision=pol.decision.upper(),
                            priority=pol.priority,
                            version=pol.version,
                            tool_name=pol.tool_name,
                            action=pol.action,
                            resource_scope=pol.resource_scope,
                        )
                except ValueError:
                    pass

            approval_uuid: UUID | None = None
            approval_summary: PlaygroundApprovalSummary | None = None
            raw_approval_id = payload_dict.get("approval_id")
            if raw_approval_id is not None:
                try:
                    approval_uuid = UUID(str(raw_approval_id))
                    ap = approval_by_id.get(approval_uuid)
                    if ap is not None:
                        ap_policy = policy_by_id.get(ap.policy_id) if ap.policy_id else None
                        approval_summary = PlaygroundApprovalSummary(
                            id=ap.id,
                            correlation_id=ap.correlation_id,
                            agent_id=ap.agent_id,
                            tool_name=ap.tool_name,
                            action=ap.action,
                            resource=ap.resource,
                            sanitized_arguments=sanitize_playground_value(ap.sanitized_arguments),
                            status=ap.status.upper(),
                            requested_at=ap.requested_at,
                            expires_at=ap.expires_at,
                            reviewed_at=ap.reviewed_at,
                            reviewer_id=ap.reviewer_id,
                            reviewer_comment=sanitize_playground_value(ap.reviewer_comment),
                            policy_id=ap.policy_id,
                            policy_name=ap_policy.name if ap_policy is not None else None,
                            execution_result_reference=sanitize_playground_value(
                                ap.execution_result_reference
                            ),
                        )
                except ValueError:
                    approval_uuid = None

            verif_detail: PlaygroundVerificationDetail | None = None
            verif_payload = payload_dict.get("verification")
            vr_row = verif_by_cid.get(trace.correlation_id)
            if isinstance(verif_payload, dict) or vr_row is not None:
                v_status = (
                    str((verif_payload or {}).get("status") or (vr_row.status if vr_row else ""))
                    .strip()
                    .upper()
                )
                verif_detail = PlaygroundVerificationDetail(
                    verification_id=(vr_row.id if vr_row is not None else None),
                    status=v_status or "NOT_APPLICABLE",
                    method=str(
                        (verif_payload or {}).get("method")
                        or (vr_row.verification_method if vr_row else "unknown")
                    ),
                    message=str(
                        sanitize_playground_value(
                            (verif_payload or {}).get("message")
                            or (vr_row.message if vr_row else "")
                        )
                    ),
                    expected_outcome=(
                        sanitize_playground_value(vr_row.expected_outcome)
                        if vr_row is not None
                        else {}
                    ),
                    observed_outcome=(
                        sanitize_playground_value(vr_row.observed_outcome)
                        if vr_row is not None
                        else {}
                    ),
                )

            raw_output = payload_dict.get("output")
            tool_results.append(
                PlaygroundToolCallResult(
                    index=index,
                    turn=trace.turn,
                    tool_call_id=trace.tool_call_id,
                    correlation_id=trace.correlation_id,
                    tool_name=trace.tool_name,
                    action=trace.action,
                    resource=trace.resource,
                    arguments=sanitize_playground_value(trace.arguments),
                    decision=decision,
                    execution_status=exec_status,
                    message=str(sanitize_playground_value(message)),
                    matched_policy=matched_policy_summary,
                    approval_id=approval_uuid,
                    approval=approval_summary,
                    verification=verif_detail,
                    output=sanitize_playground_value(raw_output)
                    if isinstance(raw_output, dict)
                    else None,
                    error_code=err_code,
                    requested_at=trace.requested_at,
                    completed_at=trace.completed_at,
                )
            )

        # Build honest, persisted lifecycle timeline from runtime timestamps + DB audit events
        lifecycle: list[PlaygroundLifecycleEvent] = [
            PlaygroundLifecycleEvent(
                id=f"{run_id}-prompt-received",
                stage="prompt_received",
                label="User prompt received",
                status="STARTED",
                message=(
                    f"Administrator instruction accepted for active agent '{agent_snapshot.name}'."
                ),
                timestamp=received_at,
                correlation_id=request_correlation_id,
            )
        ]

        tool_traces_by_turn: dict[int, list[PlaygroundToolCallResult]] = {}
        for tr_res in tool_results:
            tool_traces_by_turn.setdefault(tr_res.turn, []).append(tr_res)

        for turn_trace in loop_res.turns:
            lifecycle.append(
                PlaygroundLifecycleEvent(
                    id=f"{run_id}-llm-turn-{turn_trace.turn}",
                    stage="agent_processing",
                    label=f"Agent processing request (turn {turn_trace.turn + 1})",
                    status="EXECUTED",
                    message=(
                        f"Model '{llm_config.model}' generated {turn_trace.tool_call_count} "
                        "MCP tool call(s)."
                        if turn_trace.tool_call_count > 0
                        else f"Model '{llm_config.model}' produced final natural-language answer."
                    ),
                    timestamp=turn_trace.completed_at,
                    correlation_id=request_correlation_id,
                )
            )
            for tr_res in tool_traces_by_turn.get(turn_trace.turn, []):
                lifecycle.append(
                    PlaygroundLifecycleEvent(
                        id=f"{run_id}-tool-req-{tr_res.index}",
                        stage="tool_requested",
                        label="Tool request generated",
                        status="STARTED",
                        message=(
                            f"Requested {tr_res.tool_name}.{tr_res.action or '?'} on "
                            f"'{tr_res.resource or '?'}' via Chaperone MCP."
                        ),
                        timestamp=tr_res.requested_at,
                        correlation_id=tr_res.correlation_id,
                        tool_name=tr_res.tool_name,
                        action=tr_res.action,
                        resource=tr_res.resource,
                    )
                )
                persisted_events = audit_by_cid.get(tr_res.correlation_id, [])
                if persisted_events:
                    for ev in persisted_events:
                        pol = policy_by_id.get(ev.policy_id) if ev.policy_id else None
                        lifecycle.append(
                            PlaygroundLifecycleEvent(
                                id=str(ev.id),
                                stage=ev.event_type,
                                label=_AUDIT_STAGE_LABELS.get(ev.event_type, ev.event_type),
                                status=_audit_status_label(ev),
                                decision=ev.decision.upper(),
                                execution_status=ev.execution_status.upper(),
                                verification_status=ev.verification_status.upper(),
                                message=str(sanitize_playground_value(ev.reason)),
                                timestamp=ev.created_at,
                                correlation_id=ev.correlation_id,
                                tool_name=ev.tool_name,
                                action=ev.action,
                                resource=ev.resource,
                                policy_id=ev.policy_id,
                                policy_name=pol.name if pol is not None else None,
                                approval_id=ev.approval_id,
                                chain_seq=ev.chain_seq,
                                record_hash=ev.record_hash,
                                details=sanitize_playground_value(
                                    {
                                        "policy_metadata": ev.policy_metadata,
                                        "execution_metadata": ev.execution_metadata,
                                    }
                                ),
                            )
                        )
                elif tr_res.error_code:
                    lifecycle.append(
                        PlaygroundLifecycleEvent(
                            id=f"{run_id}-tool-err-{tr_res.index}",
                            stage="tool_validation_error",
                            label="MCP Argument Validation Failed",
                            status="FAILED",
                            message=tr_res.message,
                            timestamp=tr_res.completed_at,
                            correlation_id=tr_res.correlation_id,
                            tool_name=tr_res.tool_name,
                            action=tr_res.action,
                            resource=tr_res.resource,
                            details={"error_code": tr_res.error_code},
                        )
                    )

        overall_decision, overall_status = _summarize_overall(tool_results)
        completed_at = loop_res.completed_at or datetime.now(UTC)

        final_stage_status = (
            "VERIFIED"
            if overall_status == "EXECUTED"
            and all(
                tc.verification is None or tc.verification.status == "VERIFIED"
                for tc in tool_results
                if tc.execution_status == "EXECUTED"
            )
            else ("NOT_EXECUTED" if overall_status == "NO_TOOL_CALLS" else overall_status)
        )
        lifecycle.append(
            PlaygroundLifecycleEvent(
                id=f"{run_id}-final-result",
                stage="final_result",
                label="Final result",
                status=final_stage_status,
                decision=overall_decision,
                execution_status=overall_status,
                message=(
                    f"Completed with {len(tool_results)} tool call(s) · overall status: "
                    f"{overall_status}."
                ),
                timestamp=completed_at,
                correlation_id=request_correlation_id,
            )
        )

        sanitized_audit_events = [
            AuditEventResponse.model_validate(ev).model_copy(
                update={
                    "reason": str(sanitize_playground_value(ev.reason)),
                    "policy_metadata": sanitize_playground_value(ev.policy_metadata),
                    "execution_metadata": sanitize_playground_value(ev.execution_metadata),
                }
            )
            for ev in audit_rows
        ]

        return PlaygroundExecuteResponse(
            run_id=run_id,
            correlation_id=request_correlation_id,
            prompt=str(sanitize_playground_value(payload.prompt)),
            agent=agent_snapshot,
            execution_mode="real_llm",
            provider=_derive_safe_provider_label(llm_config.base_url),
            model=llm_config.model,
            final_response=str(sanitize_playground_value(loop_res.final_assistant_message)),
            overall_decision=overall_decision,  # type: ignore[arg-type]
            overall_status=overall_status,  # type: ignore[arg-type]
            correlation_ids=tool_cids,
            tool_calls=tool_results,
            lifecycle_events=lifecycle,
            audit_events=sanitized_audit_events,
            started_at=received_at,
            completed_at=completed_at,
        )
