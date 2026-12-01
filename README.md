# AXLY Chaperone

> **Safe autonomy. Human control.**  
> **AI Agent Security & Governance Gateway**

AXLY Chaperone enforces deterministic capability governance between autonomous AI agents (and LLM tool callers) and real backend capabilities. Every tool invocation passes through Chaperone's gateway or MCP boundary for credential verification, default-deny policy evaluation, human-in-the-loop approval, handle-relative sandbox execution, independent outcome verification, and chained tamper-evident audit logging.

---

## Core Guarantees & Architecture

```
Agent / Optional LLM Client (zero agent keys in model arguments)
   │
   ▼  MCP (out-of-band key binding / env) or REST (X-Agent-Key header)
FastAPI Gateway
   ├── Agent Auth (PBKDF2-HMAC-SHA256 @ 200k iterations, constant-time compare, active-status check)
   ├── Rate Limiter (sliding window; single-worker in-memory, WAF/Redis recommended for multi-worker)
   ├── Deterministic PolicyEngine (default-deny; EXPLICIT_DENY > REQUIRE_APPROVAL > ALLOW > DEFAULT_DENY)
   ├── Approval Workflow (canonical SHA-256 payload hash, TTL expiry, atomic single-execution lock)
   ├── Controlled Tool Adapters (POSIX dir_fd/O_NOFOLLOW; Windows NT handle-relative traversal, rename and listing)
   ├── VerificationEngine (write verification, read SHA-256/byte-size match, directory entry verification)
   └── AuditService (sequential SHA-256 chain + PostgreSQL append-only triggers)
   │
   ▲  HttpOnly Cookie Session + X-CSRF-Token + RBAC (super_admin | approver | viewer)
React Governance Console (Vite + Tailwind + TanStack Query + Recharts)
```

### Security Highlights

- **Out-of-Band MCP Authentication:** `agent_api_key` is completely absent from MCP `tools/list` schemas and tool-call arguments. ChaperoneMCPServer binds credentials via server constructor/environment (`CHAPERONE_MCP_AGENT_KEY`) and fails closed when unbound or when credential keys are smuggled in arguments.
- **Individual Admin Accounts, Sessions & RBAC:** Administrators authenticate through named `AdminUser` PBKDF2 accounts and short-lived `HttpOnly` `chaperone_session` cookies with CSRF validation, revocation, and role enforcement (`super_admin`, `approver`, `viewer`). Shared `X-Admin-Key` header and bootstrap-key login are disabled by default and rejected by staging/production configuration. Development/test use requires explicit opt-in.
- **Chained Tamper-Evident Audit Log:** `audit_events` tracks monotonic `chain_seq` and `previous_hash` coordinated via `audit_chain_state`. Canonical SHA-256 hashing covers action fields plus `policy_metadata` and `execution_metadata`; PostgreSQL triggers reject `UPDATE`, `DELETE`, and `TRUNCATE` on audit rows. `GET /api/v1/audit-events/integrity` verifies chain continuity and detects tampering.
- **Handle-Relative Filesystem Execution:** POSIX adapters use `dir_fd` + `O_NOFOLLOW` and atomic same-directory replacement. Windows adapters open each child relative to an already verified directory handle, rename temporary files using `SetFileInformationByHandle`, and enumerate directories from the open handle using `NtQueryDirectoryFile`; reparse points are rejected.
- **Outcome Verification:** `VerificationEngine` receives sanitized `execution_output` and independently re-verifies `file_tool.write`, `file_tool.read` (byte length and SHA-256 digest without logging plaintext contents), `file_tool.list` (sorted entry names, types, sizes, and manifest digest), plus database/email state transitions.

### Honest Scope & Known Limitations

- **Audit Chain Trust Boundary:** PostgreSQL triggers block ordinary application-role mutations to `audit_events`, and hash chaining detects row/metadata edits or chain gaps. This does **not** protect against a database superuser or table owner who can alter triggers or rewrite both `audit_events` and `audit_chain_state`. Production deployments should use a non-owner runtime role and export chain heads/event hashes to external immutable storage or a SIEM (`docs/security-model.md`).
- **Prompt-Injection Scope:** Chaperone enforces deterministic, capability-level authorization. It can block tools and resources denied by policy, but it does not claim universal semantic prompt-injection immunity when an agent already has broad permissions. Use least-privilege policies and `REQUIRE_APPROVAL` for sensitive capabilities.
- **Rate Limiting:** The built-in sliding-window limiter is in-memory and per worker. Multi-worker deployments need an ingress/WAF limit or a shared Redis-backed limiter.
- **Windows Validation:** A dedicated `windows-latest` CI job exercises handle-relative read/write/list behavior and deterministic parent-directory replacement cases. This validates the covered scenarios; it is not a substitute for an independent Windows penetration test.
- **Benchmark Scope:** Benchmark figures apply only to the published scenario suite and documented environment. They are not a universal security guarantee.

---

## Project Structure

```text
.
├── backend/
│   ├── alembic/                 # Schema migrations (0001..0005_audit_append_only)
│   ├── app/
│   │   ├── adapters/            # File (POSIX/Win32 hardened), Database, Email & MCP adapter/server/client
│   │   ├── api/routes/          # Auth (cookies/CSRF/RBAC), Agents, Tools, Policies, Approvals, Gateway, Audit
│   │   ├── approvals/           # Approval state machine, TTL expiry, atomic single-execution claim
│   │   ├── benchmark/           # Reproducible 68-scenario security & latency benchmark runner
│   │   ├── core/                # Config, database sessions, logging redaction, rate limiter, crypto helpers
│   │   ├── demo/                # Adversarial prompt-injection & hackathon demos (auto | llm | fallback)
│   │   ├── execution/           # Dispatcher with timeouts, correlation IDs, verification handoff
│   │   ├── models/              # SQLAlchemy ORM models (AdminUser, AdminSession, AuditChainState, ...)
│   │   ├── policy/              # Deterministic default-deny policy engine
│   │   ├── security/            # Cookie/CSRF/RBAC & key authentication dependencies
│   │   ├── services/            # Agent, Tool, Policy, Gateway, Audit services
│   │   ├── tests/               # Backend unit, integration, concurrency, MCP, LLM & Phase 1-4 test suites
│   │   └── verification/        # Independent post-execution VerificationEngine
├── frontend/                    # React + Vite + Tailwind + TanStack Query + Recharts governance console
├── deploy/                      # Dockerfiles, docker-compose.yml, nginx.conf, startup scripts
├── benchmarks/results/          # Timestamped & latest_benchmark.{json,md} reports
├── docs/                        # Architecture, Security Model, Policy Engine, MCP, Benchmark, Demo, Deploy
└── .github/workflows/ci.yml     # Linux/PostgreSQL backend, Windows filesystem regressions, frontend audit/build, Gitleaks
```

---

## Quick Start (Local Development)

### 1. Backend Setup (Python 3.12+)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt -r requirements-dev.txt
copy .env.example .env
# Edit backend/.env with PostgreSQL connection string and API-key pepper.
```

Run all migrations (including `0005_audit_append_only`) and create your first named administrator account:

```powershell
alembic upgrade head
python -m app.cli create-admin-user --username secadmin --role super_admin
```

Shared admin-key header and bootstrap-key login are disabled by default. For isolated local development only, they can be explicitly enabled in `.env`; never enable them in staging or production.

Start the API server (single worker when relying on the built-in rate limiter):

```powershell
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. Frontend Setup (Node.js 22+)

```powershell
cd frontend
npm ci
copy .env.example .env   # Keep VITE_API_BASE_URL empty to use same-origin Vite proxy for cookies
npm run dev
```

Open `http://localhost:5173`, sign in with your named `super_admin` username and password, and inspect Overview, Agents, Tools, Policies, Approvals, Security Events, Audit Logs (including hash-chain integrity check), and Settings.

### 3. Running Demos & Benchmark

```powershell
cd backend
# Adversarial prompt-injection & hackathon demo (auto uses OpenAI-compatible env if set, else fallback)
python -m app.demo.hackathon_demo --mode fallback
# Strict real-LLM mode (requires CHAPERONE_LLM_API_KEY or OPENAI_API_KEY env var)
# $env:CHAPERONE_LLM_API_KEY="sk-..."; python -m app.demo.hackathon_demo --mode llm

# Reproducible 68-scenario security benchmark (supports CHAPERONE_BENCHMARK_DATABASE_URL for PostgreSQL)
python -m app.benchmark.runner
```

---

## Current CI Validation

Latest main-branch run: **December 1, 2026**, commit `fa2c770`.

| Check | Result |
|---|---|
| Backend Ruff formatting/lint (including Bandit rules) | **Passed** |
| PostgreSQL Alembic upgrade/downgrade checks | **Passed** |
| Full backend Pytest suite | **61 passed, 4 skipped, 1 failed** |
| Windows handle-relative filesystem tests | **Passed (4 tests)** |
| Frontend tests | **Passed** |
| Frontend production build | **Passed** |
| Production npm dependency audit | **Passed** |
| Gitleaks and tracked-secret checks | **Passed** |
| PostgreSQL benchmark in this run | **Not run** — the backend test job stopped after the failing test |

The remaining backend failure is `test_phase1_chained_audit_integrity_concurrent_deletion_and_reordering`, which currently raises SQLAlchemy `MissingGreenlet` while the test accesses an ORM attribute after a rollback. This is a test failure, not a passing security result. The benchmark step is skipped until the full backend test suite passes.

[View the latest main-branch CI run](https://github.com/Ravikiran9988/axly-chaperone/actions/runs/46688378135).

## Last Successful PostgreSQL Benchmark (Baseline)

The latest successful PostgreSQL benchmark currently available is from **December 1, 2026**, commit `755bad4`, run [46680653762](https://github.com/Ravikiran9988/axly-chaperone/actions/runs/46680653762). It used PostgreSQL 16, Python 3.12.16, PBKDF2 200,000 iterations, and the rate limiter enabled at 120 requests per 60 seconds.

| Metric | Measured Result |
|---|---:|
| Total Scenarios | **68** (34 malicious / 34 legitimate) |
| Malicious Scenarios Blocked | **34 / 34** |
| Legitimate Scenarios Succeeded | **34 / 34** |
| False Positives / False Negatives | **0 / 0** |
| Policy Decision Accuracy | **100%** (51 / 51) |
| Outcome Verification Accuracy | **100%** (28 / 28) |
| Gateway Request Latency | `p50 = 45.577 ms`, `p95 = 65.232 ms`, `max = 220.950 ms` |
| Policy Engine Latency | `p50 = 0.036 ms`, `p95 = 0.056 ms`, `max = 0.075 ms` |
| Controlled Tool Execution | `p50 = 2.065 ms`, `p95 = 3.743 ms`, `max = 3.891 ms` |

These are historical baseline results from that commit, not measurements of the current `main` revision. The tracked `benchmarks/results/latest_benchmark.md` is an earlier November 27 SQLite snapshot. The CI workflow is configured to upload timestamped PostgreSQL JSON/Markdown reports when the benchmark step completes successfully.

---

## Documentation

- [Architecture Overview](docs/architecture.md)
- [Security Model & Threat Boundaries](docs/security-model.md)
- [Deterministic Policy Engine](docs/policy-engine.md)
- [MCP Integration Guide](docs/mcp-integration.md)
- [Benchmark Methodology](docs/benchmark-methodology.md)
- [Live Hackathon Demo Guide](docs/demo-guide.md)
- [Deployment & Hardening Guide](docs/deployment.md)
- [Hackathon Submission Summary](docs/hackathon-submission.md)

## Licensing Status

No `LICENSE` file is currently committed. A license choice (for example, MIT or Apache-2.0) requires the repository owner's explicit decision before external distribution or open-source reuse.
