# Architecture Overview

AXLY Chaperone acts as an inline security and governance proxy between AI agents (or MCP clients) and controlled execution adapters.

## Request & Enforcement Flow

1. **Ingress (REST Gateway or ChaperoneMCPServer):**
   - **REST API:** An agent sends `POST /api/v1/gateway/execute` or `POST /api/v1/gateway/evaluate` with its `X-Agent-Key` and a request payload.
   - **MCP (mcp Python SDK):** The model discovers sanitized tool schemas through `tools/list`. Those schemas contain **no agent credentials**. `ChaperoneMCPServer` binds the key out of band (constructor `bound_agent_key`, `credential_provider`, or `CHAPERONE_MCP_AGENT_KEY`) and rejects credential-like fields smuggled into tool arguments.
2. **Authentication & Session Security:**
   - **Agent requests:** `AgentAuth` verifies `X-Agent-Key` using PBKDF2-HMAC-SHA256 (200,000 iterations by default, plus optional pepper), constant-time digest comparison, and active-agent enforcement.
   - **Administrator requests:** The console and admin API authenticate through named `AdminUser` accounts and server-persisted `AdminSession` cookies (`chaperone_session`, HttpOnly) with CSRF validation (`chaperone_csrf` + `X-CSRF-Token`) on unsafe methods. Client-supplied `X-Admin-Actor` headers are never trusted as identity proof.
   - **RBAC:** `super_admin` manages agents, tools, policies, and administrator users; `approver` and `super_admin` review approvals; `viewer` has read-only access.
3. **Deterministic Policy Evaluation (`PolicyEngine`):**
   - Disabled agents and disabled or unregistered tools fail closed.
   - Active rules match the agent, tool, action, and normalized resource. Precedence is `EXPLICIT_DENY > REQUIRE_APPROVAL > ALLOW > DEFAULT_DENY`.
   - Policy decisions do not delegate authorization to an LLM.
4. **Human Approval Workflow (`ApprovalService`):**
   - `REQUIRE_APPROVAL` persists normalized request parameters and a canonical SHA-256 `payload_hash` with configurable TTL (900 seconds by default).
   - Reviewer identity is derived from the server-verified `AdminPrincipal`.
   - Approval execution re-checks expiry and payload integrity, then atomically claims the request so concurrent replay attempts cannot execute the same approval more than once.
5. **Controlled Execution Adapters (`ExecutionDispatcher`):**
   - `file_tool` confines paths to the sandbox. POSIX uses `dir_fd` and `O_NOFOLLOW`; Windows uses handle-based checks and rejects reparse points.
   - `database_tool` exposes structured `read`, `create`, and `update` operations on approved demo tables. Arbitrary SQL is not exposed.
   - `email_tool` supports `create_draft`, `send`, and `read` against a **local mock adapter**. A send action is policy- and approval-controlled but does not deliver real email through an external provider.
6. **Post-Execution Outcome Verification (`VerificationEngine`):**
   - Independently inspects controlled system state alongside sanitized execution output:
     - `file_tool.write`: verifies file presence, handle safety, byte length, and SHA-256 checksum.
     - `file_tool.read`: verifies reported byte size and SHA-256 digest without storing plaintext file content in audit rows.
     - `file_tool.list`: verifies sorted entry names, types, byte sizes, and manifest digest against the live sandbox directory.
     - `database_tool` and `email_tool`: verify persisted demo database state and mock email records.
7. **Hash-Chained Audit Log (`AuditService`):**
   - Sequential `chain_seq` values are allocated under `AuditChainState` concurrency locking (`pg_advisory_xact_lock` on PostgreSQL; per-engine async locking on SQLite).
   - Canonical recursive SHA-256 hashing covers the event identity, actor, correlation, action, decision, execution status, policy metadata, and execution metadata.
   - `GET /api/v1/audit-events/integrity` checks sequence continuity, hash links, metadata consistency, unchained rows, and non-decreasing timestamps.

## Database & Migration Architecture

Alembic revisions are stored under `backend/alembic/versions/`:

- `0001_initial_schema.py`: core agents, tools, policies, approvals, audit events, and verification tables.
- `0002_phase2_governance_execution.py`: approval and execution constraints.
- `0003_phase4_hardening_indexes.py`: operational indexes.
- `0004_security_remediation.py`: administrator users/sessions and audit-chain state.
- `0005_audit_append_only.py`: PostgreSQL append-only protections for audit events.

## Frontend Architecture

- React 18, Vite, Tailwind CSS, TanStack Query, React Router, Recharts, and Zod.
- `AuthContext` checks `GET /api/v1/auth/session` and sends `X-CSRF-Token` on unsafe requests.
- Session credentials are carried in server-managed cookies; API keys and session tokens are not persisted in browser `localStorage` or `sessionStorage`.

## Related Guides

- [REST and MCP API Examples](api-examples.md)
- [Security Model & Threat Boundaries](security-model.md)
- [Deployment & Hardening](deployment.md)


## Role Separation & Phase 1 Evaluation Control Plane Extensions

- **Backend RBAC (`app.security.permissions`, `app.services.admin_service`, `app.services.security_settings_service`)**: Enforces centralized `Permission` capability checks across admin user management, session revocation, security settings, dashboards (`/api/v1/dashboards/super-admin`, `/api/v1/dashboards/normal-admin`), audit log system-scope filtering, and Phase 1 evaluation APIs (`/api/v1/evaluations/*`).
- **Isolated Phase 1 Evaluation (`app.evaluation.*`)**: Executes seeded multi-category prompt-injection and policy-enforcement simulations exclusively against temporary SQLite databases and sandbox directories (`ephemeral_sqlite_sandbox`), reporting aggregate metrics, category breakdowns, and SHA-256 verified JSON/Markdown exports.
- **Role-Separated Frontend (`frontend/src/pages/*`)**: Routes `super_admin` to `/overview`, `/admin/users`, `/security-settings`, and `/evaluation`, while routing `normal_admin` strictly to `/ops` (`NormalAdminDashboard`) with dedicated sidebar navigation and `ProtectedRoute` URL guards.
