# Deterministic Policy Engine

Chaperone evaluates every tool call with pure deterministic Python logic in `backend/app/security/policy_engine.py` (`PolicyEngine`). No LLM, heuristic confidence score, or external network call participates in authorization decisions.

## Evaluation Order & Precedence

Before matching rules, the gateway verifies:
1. **Agent authentication & lifecycle:** Invalid keys or `AgentStatus.DISABLED` agents fail closed (`401`/`403`) before execution.
2. **Tool registry state:** Unregistered or `ToolStatus.DISABLED` tools fail closed immediately (`DENY`).
3. **Rule matching:** Active policies targeting `(agent_id or wildcard) AND tool_id` matching the requested `action` and normalized `resource` are evaluated strictly in this precedence order:

```text
1. EXPLICIT_DENY      -> DENY (cannot be overridden by ALLOW or REQUIRE_APPROVAL at any priority)
2. REQUIRE_APPROVAL   -> REQUIRE_APPROVAL / ALLOW resolved by highest numeric priority
                         (on a priority tie, REQUIRE_APPROVAL overrides ALLOW;
                          further ties break by agent-specific > global, exact action > '*',
                          exact scope > prefix > '*', then policy UUID)
3. No matching rule   -> DEFAULT_DENY (fail closed)
```

## Resource Canonicalization & Scope Safety

- File resources (`file_tool`) normalize POSIX slashes, reject backslashes, drive prefixes, control characters, percent-encoded traversal, reserved OS device names, and `..` traversal segments (`backend/app/security/resource_validator.py`), matching scoped prefixes such as `documents/*` strictly after canonical normalization.
- Adapter-level OS checks further confirm non-reparse/non-symlink handles stay inside `CHAPERONE_SANDBOX_DIR` even under filesystem race conditions (`MAL-13`, `MAL-14`).
- Policy parameters (`resource` vs nested tool `arguments`) are cross-validated so agents cannot smuggle an unauthorized target inside `arguments.path`, `arguments.destination`, `arguments.to`, `arguments.recipient`, `arguments.table`, or nested dictionaries/lists (`MAL-32`).

## Approval & Policy Consistency

When a rule produces `REQUIRE_APPROVAL`:
- Chaperone creates an `ApprovalRequest` record containing normalized `arguments`, canonical `payload_hash` (SHA-256), requesting `agent_id`, and `expires_at` (`now + CHAPERONE_APPROVAL_TTL_SECONDS`).
- Execution via `POST /api/v1/approvals/{id}/approve` re-checks expiration, agent/tool active status, current policy decision (so a newly added `DENY` rule still blocks execution), payload hash integrity, and atomic database transition (`approved -> executing -> executed`) before invoking the dispatcher.
- Any modification to approval parameters, expired approvals, or duplicate concurrent approvals are rejected cleanly (`409 Conflict` / `400 Bad Request`).
