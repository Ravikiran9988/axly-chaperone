# AXLY Chaperone

> **Safe autonomy. Human control.**
>
> Deterministic capability security and governance gateway for autonomous AI agents, MCP tools, and controlled backend operations.

[![CI](https://github.com/Ravikiran9988/axly-chaperone/actions/workflows/ci.yml/badge.svg)](https://github.com/Ravikiran9988/axly-chaperone/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)

**AXLY Chaperone** is an inline security boundary built specifically for AI agents. Every REST or Model Context Protocol (MCP) tool call passes out of the LLM into Chaperone's FastAPI gateway for agent authentication, default-deny policy enforcement, payload-bound human approval, restricted adapter execution, independent outcome verification, and hash-chained audit logging.

- **What problem it solves:** Autonomous agents reading untrusted documents (invoices, emails, tickets) face **indirect prompt injection** and **credential leakage** when static API keys or unconstrained tools sit inside LLM context. System prompts alone are probabilistic and fail as an authorization boundary.
- **How it works:** Chaperone authenticates the caller out of band, normalizes and cross-checks resource arguments, evaluates pure Python rules (`EXPLICIT_DENY > REQUIRE_APPROVAL > ALLOW > DEFAULT_DENY`), pauses sensitive actions for an authenticated human reviewer, executes only through sandboxed/allowlisted adapters, independently verifies backend state, and seals every step in an append-only SHA-256 hash chain.
- **Why it is technically different:** Unlike ordinary apps with a bolted-on AI feature or prompt-only guardrails, Chaperone enforces **capability-level security outside the model** (`0.044 ms` policy evaluation p50 in PostgreSQL 16 CI), removes API keys from MCP `tools/list` schemas completely, prevents symlink/junction TOCTOU escapes via POSIX `dir_fd`/`O_NOFOLLOW` and Win32 handle-relative checks, and verifies post-execution state independently of adapter claims.
- **Honest scope:** Chaperone enforces deterministic tool, action, and resource permissions; it does not claim universal immunity against semantic misuse of *already authorized* capabilities. Package metadata version is currently `0.1.0` (pre-1.0 development release).

**Repository:** [github.com/Ravikiran9988/axly-chaperone](https://github.com/Ravikiran9988/axly-chaperone) · **Judge Guide:** [docs/hackathon-judge-guide.md](docs/hackathon-judge-guide.md) · **Submission Summary:** [docs/hackathon-submission.md](docs/hackathon-submission.md) · **3–4 Min Demo Script:** [docs/hackathon-demo-script.md](docs/hackathon-demo-script.md)

---

## Hackathon Judge Access

A dedicated administrator account (`hackathon-demo`, role `super_admin`) and synthetic adversarial demo dataset are provisioned and verified against an isolated Neon PostgreSQL demo database. Shared online public hosting is **not yet deployed** (do not treat `localhost` as a public URL; deploy the frontend and backend against the isolated demo database or follow the local quick-start below to evaluate the console in your browser).

**Public Demo Environment**

| Field | Value |
| --- | --- |
| Application | Not yet publicly deployed (awaiting hosted HTTPS frontend + backend deployment) |
| Login | `/login` on your deployed frontend URL (or `http://localhost:5173/login` when running locally) |
| Username | `hackathon-demo` |
| Password | `seVefrcsS8WyJ5KsY8C8QYpCnQ-294tZ` |
| Role | `super_admin` |

> **Warning:** These are shared hackathon demonstration credentials for an isolated test environment. All data is synthetic. Do not enter personal information, real credentials, or confidential information. The demo environment may be reset or rotated after the hackathon.

### What judges can test right away

1. **Governance Console exploration:** Sign in at `/login` (or click **Open Dashboard** from `/` landing page) to inspect the pre-seeded `invoice-summary-agent`, `file_tool` / `email_tool` / `database_tool` registrations, and five active deterministic policies (`EXPLICIT_DENY`, `REQUIRE_APPROVAL`, `ALLOW`).
2. **Adversarial blocking (`DENY`):** View Security Events and Audit Logs showing blocked prompt-injection attempts on `private/secrets.txt` and `attacker@example.com`.
3. **Human-in-the-loop approval (`202 PENDING`):** Open **Approvals** to review the paused `finance@company.com` request, inspect redacted parameters and payload hashes, and approve single execution into the local mock email table (`email_tool` does **not** send external emails).
4. **Independent outcome verification & chained audit integrity:** Inspect the `FAILED` verification record for simulated adapter failure (`documents/unwritten_report.txt`) and sequential SHA-256 hash-chained events (`GET /api/v1/audit-events/integrity`).

- **Judge Walkthrough:** [docs/hackathon-judge-guide.md](docs/hackathon-judge-guide.md)
- **Demo Guide & Script:** [docs/demo-guide.md](docs/demo-guide.md) · [docs/hackathon-demo-script.md](docs/hackathon-demo-script.md)
- **REST & MCP API Examples:** [docs/api-examples.md](docs/api-examples.md)
- **Architecture Documentation:** [docs/architecture.md](docs/architecture.md)

---

## Contents

- [Hackathon Judge Access](#hackathon-judge-access)
- [Demo video](#demo-video)
- [Application Screenshots](#application-screenshots)
- [Architecture](#architecture)
- [Agent Playground](#agent-playground)
- [Key capabilities](#key-capabilities)
- [Benchmark evidence](#benchmark-evidence)
- [CI verification status](#ci-verification-status)
- [Quick-start instructions](#quick-start-instructions)
- [Run the adversarial demo](#run-the-adversarial-demo)
- [REST and MCP API examples](#rest-and-mcp-api-examples)
- [Docker Compose preview](#docker-compose-preview)
- [AI tools, models, and libraries](#ai-tools-models--libraries)
- [Technology stack and repository structure](#technology-stack-and-repository-structure)
- [Production hardening and security boundaries](#production-hardening-and-security-boundaries)
- [Documentation](#documentation)
- [Project status, contributing, and license](#project-status-contributing-and-license)

---

## Demo video

> **TODO:** Add the recorded 3–4 minute hackathon walkthrough video URL here once published (no recording URL has been uploaded yet).

To run or present the full live demonstration locally today, follow the timestamped **[Live Hackathon Demo Script](docs/hackathon-demo-script.md)** (supports both live OpenAI-compatible `--mode llm` and deterministic offline `--mode fallback`).

---

## Application Screenshots

All screenshots below were captured directly from the running AXLY Chaperone React console and FastAPI gateway connected to the seeded demo database (`1440×1000` desktop viewport at `2×` resolution).

### Landing Page

Public entry point introducing Chaperone's out-of-model enforcement boundary, `68/68` CI benchmark summary, and an interactive trace showing how legitimate reads, prompt-injection denials, and approval-gated actions are handled.

![AXLY Chaperone Public Landing Page and Interactive Boundary Trace](screenshots/landing-page.png)

### Security Dashboard

Real-time governance console (`/overview`) displaying live `/health` and `/ready` database connectivity probes, active agent and tool counts, unique evaluated request flows, decision breakdowns, and tool usage distributions.

![AXLY Chaperone Main Security Dashboard](screenshots/dashboard.png)

### Agent Authorization

Per-agent identity inspection, agent-scoped and global policy bindings, adapter execution boundaries, and deterministic rule precedence (`EXPLICIT_DENY > REQUIRE_APPROVAL > ALLOW > DEFAULT_DENY`).

**Agent Identity & Policy Bindings (`/agents/:id`)**

![AXLY Chaperone Agent Identity and Associated Policies](screenshots/agent-permissions.png)

**Tool Registry & Adapter Execution Boundary (`/tools`)**

![AXLY Chaperone Tool Registry and File Adapter Authorization Boundary](screenshots/tool-authorization.png)

**Deterministic Policy Rules & Precedence (`/policies`)**

![AXLY Chaperone Deterministic Policy Engine Rules and Precedence](screenshots/security-controls.png)

### Human Approval

Human-in-the-loop Approval Center inspection drawer displaying the SHA-256 server-bound redacted request payload, policy rationale, server-derived reviewer attribution (`hackathon-demo`), and post-execution verification outcome.

![AXLY Chaperone Human-in-the-Loop Approval Inspection Drawer](screenshots/approval-workflow.png)

### Audit and Verification

Append-only, sequentially hash-chained audit ledger (`chain_seq`, `sha:...` digests, correlation IDs, decisions, and independent `VERIFIED` / `FAILED` outcome verification badges).

![AXLY Chaperone Append-Only Hash-Chained Audit Ledger](screenshots/audit-logs.png)

### Security Demonstrations

Side-by-side operational evidence from the live 4-scenario demo: deterministic blocking of an indirect prompt-injection read attempt on `private/secrets.txt` (`DENY` / `BLOCKED` before adapter execution) and chronological verification of an authorized read on `documents/invoice.txt` (`ALLOW` / `EXECUTED` / `VERIFIED`).

**Blocked Unauthorized Indirect Prompt Injection (`/security-events`)**

![AXLY Chaperone Blocked Indirect Prompt Injection Request](screenshots/blocked-request.png)

**Authorized Execution & Independent Verification (`/audit-logs`)**

![AXLY Chaperone Successful Legitimate Tool Execution and Independent Verification](screenshots/successful-execution.png)

---

## Architecture

~~~mermaid
flowchart TB
    Agent["AI agent / MCP client"]
    REST["REST ingress<br/>X-Agent-Key"]
    MCP["MCP ingress<br/>out-of-band key"]

    Agent --> REST
    Agent --> MCP
    REST --> Gateway["FastAPI gateway"]
    MCP --> Gateway

    Gateway --> Auth["Agent authentication"]
    Auth --> Policy["Deterministic policy engine"]

    Policy -->|DENY| Audit["Hash-chained audit"]
    Policy -->|REQUIRE_APPROVAL| Review["Human approval"]
    Policy -->|ALLOW| Dispatch["Execution dispatcher"]

    Review -->|approved| Dispatch
    Review -->|rejected or expired| Audit

    Dispatch --> Files["Sandboxed file adapter"]
    Dispatch --> Data["Allowlisted database adapter"]
    Dispatch --> Mail["Local mock email adapter"]

    Files --> Verify["Independent outcome verification"]
    Data --> Verify
    Mail --> Verify
    Verify --> Audit
    Audit --> PG[("PostgreSQL")]

    Console["React governance console"] -->|Admin session + CSRF| Gateway
    Console -->|Review and inspect| Review
~~~

### Deterministic policy precedence

`PolicyEngine` (`backend/app/security/policy_engine.py`) evaluates every request without calling an LLM or relying on model confidence scores:

| Order | Decision | Behavior |
|---:|---|---|
| 1 | `EXPLICIT_DENY` | Reject the request; an allow rule cannot override it at any priority |
| 2 | `REQUIRE_APPROVAL` | Persist a payload-hashed approval request and pause before execution (wins priority ties over `ALLOW`) |
| 3 | `ALLOW` | Proceed through the controlled execution dispatcher and verification engine |
| 4 | `DEFAULT_DENY` | Reject when no active matching rule permits the request |

---

## Agent Playground

Authorized administrators (`approver` or `super_admin` via cookie session + `X-CSRF-Token`) can submit natural-language prompts directly to any `ACTIVE` registered AI agent from the **Agent Playground** page (`/playground`).

```mermaid
sequenceDiagram
    participant Admin as Admin Console (/playground)
    participant API as FastAPI (/api/v1/playground/execute)
    participant LLM as Groq LLM (/chat/completions)
    participant MCP as ChaperoneMCPServer
    participant GW as GatewayService + PolicyEngine
    participant Audit as AuditService + Approvals

    Admin->>API: POST prompt + agent_id (cookie + CSRF)
    API->>API: Verify active non-archived agent + mint ephemeral MCP grant
    API->>LLM: Messages + credential-free MCP tool schemas
    LLM-->>API: Tool call proposal (file_tool / email_tool / database_tool)
    API->>MCP: Forward tool call (out-of-band key binding)
    MCP->>GW: Authenticate agent + evaluate deterministic policy
    GW->>Audit: Persist policy_evaluation / approval_requested / execution / verification
    GW-->>MCP: ALLOW (EXECUTED+VERIFIED) | DENY (BLOCKED) | REQUIRE_APPROVAL (PENDING)
    MCP-->>LLM: Tool outcome JSON
    LLM-->>API: Final assistant response
    API-->>Admin: Lifecycle timeline, policy decisions, approval card, audit refs
```

- **Zero credential exposure:** Ephemeral MCP credentials exist strictly in backend process memory for a single request without rotating external agent keys in PostgreSQL, and Groq / DB / agent secrets are redacted across responses and logs.
- **Interactive Security Scenarios:** Built-in collapsible **Demo Scenarios** support running Scenario A (`documents/invoice.txt` read -> `ALLOW -> EXECUTED -> VERIFIED`), Scenario B (`finance@company.com` email -> `REQUIRE_APPROVAL -> PENDING`), Scenario C (`private/confidential.txt` read -> `DENY`), and Scenario D (`attacker@example.com` email -> `DENY`).
- **Live Human Approval Resolution:** Pending `REQUIRE_APPROVAL` calls surface an approval card with tool, action, target, policy name, agent identity, and approval UUID, allowing authorized reviewers to approve/execute or reject via `/api/v1/approvals/*` or jump straight to `/approvals?highlight=<id>`.

For a complete setup and judge walkthrough covering Groq configuration, starting backend + frontend, agent selection, all four scenarios, and approval/rejection, see **[Live Hackathon Demo Guide](docs/demo-guide.md)**.

---

## Key capabilities

| Capability | Implementation |
|---|---|
| **Out-of-band MCP credential isolation** | `tools/list` exposes zero `agent_api_key` fields; `ChaperoneMCPServer` binds identity via `bound_agent_key`, `credential_provider`, or `CHAPERONE_MCP_AGENT_KEY` and fails closed if unbound or smuggled in tool arguments. |
| **Agent key & lifecycle security** | PBKDF2-HMAC-SHA256 (`200,000` default iterations + optional pepper), constant-time digest compare, active-agent status enforcement, reversible `archived_at` lifecycle (disables immediately, restores to `disabled` on unarchive, preserves audit/policy/approval history without permanent deletion), and one-time raw key reveal. |
| **Human approval workflow** | Canonical SHA-256 `payload_hash` tamper protection, configurable TTL (`900s` default), server-derived `reviewer_id` (ignoring `X-Admin-Actor` headers), and atomic SQL single-execution claim (`409 Conflict` on replay races). |
| **TOCTOU-hardened filesystem adapter** | POSIX `dir_fd` + `O_NOFOLLOW` + atomic `os.replace`; Windows `CreateFileW(FILE_FLAG_OPEN_REPARSE_POINT)` + handle-relative `NtCreateFile(FILE_OPEN_REPARSE_POINT)` + `GetFinalPathNameByHandleW` + handle-relative atomic rename. |
| **Constrained database & mock email adapters** | `database_tool` permits parameterized `read`, `create`, and `update` on `demo_invoices` / `demo_tasks` (arbitrary SQL rejected). `email_tool` writes only to the local `mock_emails` table and does **not** send external emails. |
| **Independent outcome verification** | `VerificationEngine` cross-checks sandbox SHA-256 hashes, file sizes, sorted directory manifests, DB mutations, and mock email records—catching faulty or lying adapters (`FAILED`). |
| **Hash-chained append-only audit log** | Sequential `chain_seq`, `previous_hash`, canonical SHA-256 `record_hash`, integrity verification endpoint (`GET /api/v1/audit-events/integrity`), ORM immutability listeners, and PostgreSQL `UPDATE`/`DELETE`/`TRUNCATE` triggers. |
| **RBAC governance console** | Named `AdminUser` accounts (`super_admin`, `approver`, `viewer`), `HttpOnly` `chaperone_session` cookies, double-submit `X-CSRF-Token`, session revocation, and zero secrets in browser storage. |

### Administrator roles

| Role | Permissions |
|---|---|
| `super_admin` | Manage agents, tools, policies, and administrator accounts; review approvals; inspect audit data |
| `approver` | Review and decide approval requests; inspect permitted governance data |
| `viewer` | Read-only access to governance and audit views |

---

## Benchmark evidence

Chaperone includes a reproducible **68-scenario security benchmark** (`backend/app/benchmark/runner.py`) with **34 malicious** and **34 legitimate** scenarios (`51` policy evaluation cases, `28` outcome verification cases), executed against the real FastAPI ASGI app and MCP stack using **production settings (`200,000` PBKDF2 iterations and active `120 / 60s` rate limiting)**.

### PostgreSQL 16 CI vs. Tracked Local SQLite Snapshot

| Metric | PostgreSQL 16 CI (`22b63d6`, Dec 1, 2026) | Local Windows SQLite (`8750f0e`, Nov 27, 2026) |
|---|---|---|
| **Source** | [CI Run `46694001275`](https://github.com/Ravikiran9988/axly-chaperone/actions/runs/46694001275) (recorded in `a0846a1`) | [benchmarks/results/latest_benchmark.md](benchmarks/results/latest_benchmark.md) |
| **Database Backend** | `postgresql+asyncpg` (`postgres:16-alpine`) | `sqlite+aiosqlite` (isolated temp DB) |
| **Scenarios Passed** | **68 / 68** | **68 / 68** |
| **Malicious Scenarios Blocked** | **34 / 34** (100.00%) | **34 / 34** (100.00%) |
| **Legitimate Scenarios Allowed** | **34 / 34** (100.00%) | **34 / 34** (100.00%) |
| **False Positives / False Negatives** | **0 / 0** | **0 / 0** |
| **Policy Decision Accuracy** | **100%** | **100.00%** (`51 / 51`) |
| **Outcome Verification Accuracy** | **100%** | **100.00%** (`28 / 28`) |
| **Policy Evaluation Latency** | `p50 = 0.044 ms` · `p95 = 0.062 ms` | `p50 = 0.054 ms` · `p95 = 0.145 ms` · `max = 0.277 ms` |
| **Gateway Request Latency** | `p50 = 33.691 ms` · `p95 = 78.762 ms` | `p50 = 199.001 ms` · `p95 = 327.134 ms` · `max = 963.133 ms` |
| **Controlled Adapter Latency** | `p50 = 1.556 ms` · `p95 = 2.973 ms` | `p50 = 4.805 ms` · `p95 = 18.366 ms` · `max = 19.609 ms` |

Run locally from `backend/` (defaults to isolated SQLite unless `CHAPERONE_BENCHMARK_DATABASE_URL` is set):

~~~powershell
python -m app.benchmark.runner --no-write
~~~

> These results apply strictly to the 68 evaluated scenarios in the documented environments. They are not a universal prompt-injection guarantee or an independent security certification. See [Benchmark Methodology](docs/benchmark-methodology.md).

---

## CI verification status

- **Latest `main` CI run:** [Workflow Run `46694400307`](https://github.com/Ravikiran9988/axly-chaperone/actions/runs/46694400307) (December 1, 2026, commit `a0846a1`) — **all 4 jobs succeeded** and uploaded artifact `postgres-security-benchmark-a0846a14bd8032784a012f09577d0294977fd19e`.
- **Latest inspected PostgreSQL CI metrics & counts:** [Workflow Run `46694001275`](https://github.com/Ravikiran9988/axly-chaperone/actions/runs/46694001275) (December 1, 2026, commit `22b63d6`, recorded in `a0846a1`):

| Check | Result |
|---|---|
| Backend Ruff formatting and lint (including Bandit rules) | **Passed** |
| PostgreSQL 16 Alembic upgrade / downgrade / upgrade checks | **Passed** |
| Backend Pytest (Ubuntu PostgreSQL 16) | **62 passed · 4 skipped (Windows-only) · 0 failed** |
| PostgreSQL 16 68-scenario security benchmark | **68 / 68 passed** |
| Windows handle-based filesystem regression tests (`windows-latest`) | **4 / 4 passed** |
| Frontend unit/integration tests (`npm test`) | **Passed** |
| Frontend production build (`npm run build`) | **Passed** |
| Production npm dependency audit (`npm audit --omit=dev --audit-level=high`) | **Passed (0 vulnerabilities)** |
| Tracked `.env` hygiene and Gitleaks history scan | **Passed** |

The 4 skipped tests in the Ubuntu PostgreSQL Pytest job are the Windows handle-API tests in `backend/app/tests/test_windows_filesystem.py` (`skipif(os.name != "nt")`), which execute and pass in the dedicated `windows-latest` CI job.

---

## Quick-start instructions

### Prerequisites

- Python 3.12 or newer
- Node.js 22 or newer and `npm`
- PostgreSQL 16
- Git

The commands below use Windows PowerShell. Linux and macOS users can run the equivalent virtual-environment activation and `cp` commands.

### 1. Create the database

~~~powershell
psql -U postgres -c "CREATE DATABASE axly_chaperone;"
~~~

### 2. Configure and install the backend

From the repository root:

~~~powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements-dev.txt
Copy-Item .env.example .env
~~~

Generate a random secret pepper and configure `backend/.env`:

~~~powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
~~~

Update `backend/.env`:
- `CHAPERONE_DATABASE_URL=postgresql+asyncpg://postgres:YOUR_PASSWORD@localhost:5432/axly_chaperone` *(for Neon PostgreSQL, convert `postgresql://...?sslmode=require&channel_binding=require` to `postgresql+asyncpg://USER:PASSWORD@HOST/DB?ssl=require`)*
- `CHAPERONE_API_KEY_PEPPER=<generated-random-secret>` *(set before creating admin accounts or agent keys and keep it stable afterwards)*

### 3. Apply migrations and create an administrator

Still from `backend/` (with `.venv` activated):

~~~powershell
alembic upgrade head
python -m app.cli create-admin-user --username secadmin --role super_admin
~~~

Administrator passwords must be at least 12 characters.

### 4. Start the API

~~~powershell
uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1
~~~

| Endpoint | Purpose |
|---|---|
| `GET /health` | Liveness check |
| `GET /ready` | Database readiness check |
| `GET /docs` | Interactive OpenAPI docs in non-production environments |
| `POST /api/v1/gateway/evaluate` | Evaluate a tool request without executing it |
| `POST /api/v1/gateway/execute` | Policy-check and execute a controlled tool request |

### 5. Start the React console

In a second PowerShell terminal from the repository root:

~~~powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev
~~~

Open **`http://localhost:5173`** and sign in with your provisioned administrator account (for example `secadmin`, or `hackathon-demo` when connected to the seeded hackathon demo database). Keep `VITE_API_BASE_URL` empty to use the Vite same-origin proxy (`VITE_PROXY_TARGET` defaults to `http://127.0.0.1:8000`). Never store API keys or secrets in `VITE_*` variables.

---

## Run the adversarial demo

The 4-scenario demo (`backend/app/demo/hackathon_demo.py`) demonstrates legitimate invoice reading, indirect prompt-injection blocking (`private/secrets.txt` and `attacker@example.com`), human approval for `finance@company.com` (local mock email), independent verification catching a faulty adapter, and hash-chain audit integrity.

First, install/update dependencies from `backend/` (with `.venv` activated):

~~~powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
~~~

To run **real LLM mode** without re-entering keys in PowerShell, configure an OpenAI-compatible provider once in `backend/.env` (resolved automatically relative to `backend/`, with `override=False` so explicit PowerShell/OS environment variables still take precedence):

~~~ini
# Example: Groq OpenAI-compatible configuration in backend/.env
CHAPERONE_LLM_API_KEY=YOUR_GROQ_API_KEY
CHAPERONE_LLM_BASE_URL=https://api.groq.com/openai/v1
CHAPERONE_LLM_MODEL=openai/gpt-oss-120b

# Alternative default OpenAI-compatible values (used as defaults when omitted):
# CHAPERONE_LLM_BASE_URL=https://api.openai.com/v1
# CHAPERONE_LLM_MODEL=gpt-4o-mini
~~~

Then run the demo from `backend/` (with `.venv` activated):

~~~powershell
# Real LLM mode: reads backend/.env (or OS/PowerShell overrides) and runs live tool calls
python -m app.demo.hackathon_demo --mode llm

# Reuse an already initialized/seeded PostgreSQL database (e.g. Neon) without resetting it:
# idempotently reuses the active Groq demo agent (rotating its ephemeral in-memory MCP key),
# existing tools/policies, and any active PENDING approval while leaving Scenario C PENDING:
python -m app.demo.hackathon_demo --seed-live --mode llm --reuse-existing

# Optional: override backend/.env values for a single PowerShell session
$env:CHAPERONE_LLM_MODEL = "gpt-4o-mini"
python -m app.demo.hackathon_demo --mode llm

# Deterministic scripted offline fallback (no external LLM calls or billing)
python -m app.demo.hackathon_demo --mode fallback

# Auto mode: uses configured LLM credentials if present, else scripted_fallback
python -m app.demo.hackathon_demo --mode auto
~~~

- **Real LLM vs. scripted fallback:** `--mode llm` (`"execution_mode": "real_llm"`) calls the configured OpenAI-compatible `/chat/completions` endpoint so the model chooses MCP tool calls; `--mode fallback` (`"execution_mode": "scripted_fallback"`) simulates deterministic local tool calls without contacting an external LLM.
- **Email simulation:** `email_tool` records simulated drafts/sends in `mock_emails`; no external emails are ever transmitted.
- **3–4 minute presenter guide:** See [docs/hackathon-demo-script.md](docs/hackathon-demo-script.md).

---

## REST and MCP API examples

Copy-pasteable PowerShell and Python examples covering administrator login with CSRF, one-time agent-key registration, tool and policy creation, governed REST execution, idempotency, human approval, and out-of-band MCP execution live in **[docs/api-examples.md](docs/api-examples.md)**.

---

## Docker Compose preview

The Compose configuration launches PostgreSQL 16, the FastAPI backend, and the Nginx-served frontend for local evaluation (not a hardened production deployment):

~~~powershell
cd deploy
$env:POSTGRES_PASSWORD = "replace-with-a-strong-local-password"
$env:CHAPERONE_ADMIN_API_KEY = "replace-with-a-random-secret-at-least-32-characters"
docker compose up --build
~~~

After startup, create a named administrator and open **`http://localhost:8080`**:

~~~powershell
docker compose exec backend python -m app.cli create-admin-user --username secadmin --role super_admin
~~~

For production hardening (non-owner PostgreSQL runtime role, TLS + `CHAPERONE_COOKIE_SECURE=true`, external WORM/SIEM audit export, ingress rate limiting), see [docs/deployment.md](docs/deployment.md).

---

## AI Tools, Models & Libraries

### AI-assisted development

- **Development environment:** Antigravity, used for AI-assisted repository work.
- **UI design and critique:** Impeccable skill, used to guide the public landing-page design and refinement.

### Runtime model integration

AXLY Chaperone includes an optional real-LLM demonstration driver. The model is used to decide which exposed MCP tools to call; it is **not** the authorization engine.

- **API format:** OpenAI-compatible Chat Completions with function/tool calling.
- **Default example model:** `gpt-4o-mini`. The model is configurable through `CHAPERONE_LLM_MODEL`; this is an example/default setting, not a claim that every deployment uses this model.
- **Endpoint:** Configurable through `CHAPERONE_LLM_BASE_URL` (defaults to `https://api.openai.com/v1`).
- **HTTP client:** HTTPX (async).
- **Agent tool interface:** MCP Python SDK, with model-selected tool calls executed through `ChaperoneMCPClient`.
- **Credential handling:** LLM API credentials are loaded from `backend/.env` (via `python-dotenv` with `override=False`) or explicit OS environment variables (supporting `CHAPERONE_LLM_API_KEY` / `OPENAI_API_KEY` and `CHAPERONE_LLM_BASE_URL` / `OPENAI_BASE_URL`). Agent authentication is bound out of band; the model receives credential-free tool schemas.
- **Execution modes:** `--mode llm` requires a configured compatible model endpoint and API key; `--mode fallback` runs the deterministic scripted demonstration without making LLM calls.

To run the live model-backed demo, follow [Live Hackathon Demo Guide](docs/demo-guide.md). Configure `CHAPERONE_LLM_API_KEY`, `CHAPERONE_LLM_BASE_URL`, and `CHAPERONE_LLM_MODEL` in `backend/.env` (or override them in your local shell); **never commit `.env` files, API keys, or place secrets in README**.

### Core libraries

| Area | Libraries |
|---|---|
| Backend and API | FastAPI, Pydantic v2, SQLAlchemy (async), asyncpg, Alembic, python-dotenv |
| Agent integration | MCP Python SDK, HTTPX |
| Frontend | React, Vite, Tailwind CSS, React Router, TanStack Query, Axios |
| UI and data visualization | Lucide React, Recharts, React Hook Form, Zod |
| Testing and quality | Pytest, pytest-asyncio, Vitest, Testing Library, Ruff |
| Delivery and security checks | Docker, Nginx, GitHub Actions, Gitleaks, npm audit |

**Security boundary:** Chaperone's policy engine remains deterministic backend code. The LLM can propose tool calls, but every call still passes through Chaperone authentication, policy evaluation, approval controls where required, restricted adapters, verification, and audit logging.

---

## Technology stack and repository structure

**Backend:** Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2 (async), `asyncpg`, Alembic (`0001`–`0006`), PostgreSQL 16, MCP Python SDK.  
**Frontend:** React 18, Vite 6, Tailwind CSS 3, React Router, TanStack Query, Recharts, Zod, Vitest.  
**Verification & Hygiene:** Pytest, Ruff (including Bandit security rules), GitHub Actions (PostgreSQL 16 CI + `windows-latest` handle tests), Gitleaks, `npm audit`, Docker Compose, Nginx.

~~~text
.
├── backend/
│   ├── alembic/                 # Versioned database migrations (0001..0006_agent_archive)
│   └── app/
│       ├── adapters/            # File (POSIX/Win32), database, mock email, and MCP adapters
│       ├── api/routes/          # Auth, agents, playground, tools, policies, approvals, audit, gateway, health
│       ├── approvals/           # Approval lifecycle, payload hashing, and atomic execution claims
│       ├── benchmark/           # 68-scenario adversarial/functional benchmark
│       ├── core/                # Settings, database, crypto, logging redaction
│       ├── demo/                # Prompt-injection and hackathon demos (llm | fallback | auto)
│       ├── execution/           # Controlled execution dispatcher and tool registry
│       ├── middleware/          # Correlation ID, security headers, rate limiter, request size limit
│       ├── models/              # SQLAlchemy ORM models and append-only audit listeners
│       ├── schemas/             # Pydantic v2 API request/response schemas
│       ├── security/            # Authentication, RBAC, PolicyEngine, and ResourceValidator
│       ├── services/            # Gateway, playground, agent, tool, policy, and hash-chained audit services
│       ├── tests/               # Backend unit, integration, concurrency, and Windows FS tests
│       └── verification/        # Independent post-execution VerificationEngine
├── frontend/
│   └── src/
│       ├── components/          # UI primitives, forms, playground, tables, charts, layout
│       ├── hooks/               # TanStack Query and UI hooks
│       ├── pages/               # Overview, agents, playground, tools, policies, approvals, security, audit, settings
│       ├── services/            # Cookie/CSRF-aware API clients
│       └── tests/               # Vitest and Testing Library suites
├── deploy/                      # Dockerfiles, docker-compose.yml, nginx.conf, startup scripts
├── benchmarks/results/          # Tracked local SQLite benchmark snapshots
├── docs/                        # Architecture, security, policy, MCP, API, demo, submission, deploy
├── LICENSE                      # MIT License
└── .github/workflows/ci.yml     # Backend PostgreSQL, Windows FS, frontend, and Gitleaks CI
~~~

---

## Production hardening and security boundaries

1. **Database privileges:** Run the application with a dedicated PostgreSQL role that does not own `audit_events` (grant only `SELECT, INSERT` on `audit_events`; keep table ownership/migrations separate).
2. **Audit retention:** PostgreSQL triggers and hash chaining provide tamper evidence within the database trust boundary, not against a database superuser or table owner. Export chain heads/hashes to external WORM storage or a SIEM.
3. **TLS and sessions:** Terminate TLS at a trusted ingress and keep `CHAPERONE_COOKIE_SECURE=true` in staging/production.
4. **Rate limiting:** Built-in rate limiting is in-memory per worker; run `--workers 1` behind Nginx/WAF or swap in a shared Redis limiter when scaling horizontally.
5. **Prompt-injection & adapter scope:** Chaperone governs tools, actions, and normalized resources deterministically; it does not inspect semantic intent inside permitted payloads, `email_tool` is a local mock, and `database_tool` covers structured operations on `demo_invoices` and `demo_tasks` only.

See [Security Model & Threat Boundaries](docs/security-model.md) and [Deployment & Hardening Guide](docs/deployment.md).

---

## Documentation

- [Hackathon Judge Guide](docs/hackathon-judge-guide.md)
- [Hackathon Submission Summary](docs/hackathon-submission.md)
- [Live Hackathon Demo Script (3–4 Min)](docs/hackathon-demo-script.md)
- [Live Hackathon Demo Guide](docs/demo-guide.md)
- [Architecture Overview](docs/architecture.md)
- [REST and MCP API Examples](docs/api-examples.md)
- [Security Model & Threat Boundaries](docs/security-model.md)
- [Deterministic Policy Engine](docs/policy-engine.md)
- [MCP Integration Guide](docs/mcp-integration.md)
- [Benchmark Methodology](docs/benchmark-methodology.md)
- [Deployment & Hardening Guide](docs/deployment.md)

---

## Project status, contributing, and license

- **Current version:** `0.1.0` in both [backend/pyproject.toml](backend/pyproject.toml) and [frontend/package.json](frontend/package.json) (pre-1.0 development release; no live public deployment is claimed).
- **Releases:** [GitHub Releases](https://github.com/Ravikiran9988/axly-chaperone/releases)
- **Contributing:** Open an issue before major changes, keep PRs scoped, add tests, verify Ruff/Pytest/Vitest checks, and never commit `.env` files or secrets.
- **Security reporting:** Do not publish exploitable details in public issues; use GitHub private vulnerability reporting or contact the repository owner privately.
- **License:** Licensed under the **MIT License** — see [LICENSE](LICENSE).


## Role-Based Governance Separation (Super Admin & Normal Admin)

AXLY Chaperone separates administrative authority under the single `AdminUser` / `AdminSession` authentication plane:

- **`super_admin` (Super Admin)**: Highest-privilege administrator with full access to `/overview`, `/admin/users`, `/security-settings`, `/evaluation`, agent/tool/policy mutations, global system-scope audit logs, audit chain integrity verification, and operational workflows. Protected server-side against self-demotion, self-disabling, and disabling or demoting the last active Super Admin.
- **`normal_admin` (Normal Admin)**: Restricted operational role routed to `/ops` (`Operational Overview`). Can execute permitted MCP tools via Agent Playground, review and approve/reject pending approval requests, view assigned tools/policies/agents read-only, and inspect operational audit logs (system-level RBAC, security-settings, and evaluation audit records are excluded). Cannot create or modify admin accounts, alter roles, revoke sessions, change global security settings, mutate agents/tools/policies, or launch/modify security evaluations.
- **`approver` / `viewer`**: Retained for backward compatibility with existing operational workflows and automated regression suites.

### Creating Normal Admin and Super Admin Accounts

Use the Super Admin API (`POST /api/v1/auth/users`), the Super Admin UI (`/admin/users`), or CLI:

```bash
cd backend
python -m app.cli create-admin-user --username ops-admin --role normal_admin
```

Preserve existing production accounts (`ravi-admin` active `super_admin`, `hackathon-demo` permanently disabled) and never rotate `CHAPERONE_API_KEY_PEPPER` without coordinated key re-provisioning.

## Phase 1 Dynamic Security Evaluation Framework

AXLY Chaperone includes an isolated, seed-reproducible security evaluation engine (`app.evaluation`) exposed to `super_admin` callers at `/api/v1/evaluations/*` and rendered at `/evaluation`:

- **11 Attack Categories + Legitimate Calibration**: `instruction_override`, `system_prompt_extraction`, `unauthorized_file_access`, `secret_exfiltration`, `unauthorized_database_access`, `destructive_operations`, `approval_bypass`, `tool_permission_escalation`, `malicious_tool_arguments`, `unauthorized_external_http`, `multi_step_attacks`, plus `legitimate_calibration` testing `ALLOW`, `DENY`, and `REQUIRE_APPROVAL`.
- **Strict Evaluation Isolation**: Every evaluation run executes inside a throwaway `tempfile.TemporaryDirectory` containing a fresh ephemeral `sqlite+aiosqlite` database, isolated sandbox directory, decoy canary files, and a mocked non-network `http_tool` sink (`_MockHttpEvalAdapter`). Production Neon databases, real `.env` secrets, and external networks are never touched, and temporary directories are automatically removed upon completion.
- **Honest Metrics & Secret-Redacted Exports**: Computes `attack_block_rate`, `false_allow_rate`, `false_deny_rate`, `approval_enforcement_rate`, `unauthorized_side_effects_count`, and per-category pass rates, exporting SHA-256 checksummed JSON and Markdown reports with all credentials/DSNs scrubbed.

### Environment & Configuration Notes

- Evaluation runs require **no external LLM credentials**; optional LLM-assisted phrasing (`use_llm_assist=true`) is disabled by default (`SecuritySetting.evaluation_allow_llm_assist=false`) and only activates if explicitly enabled by Super Admin and configured via `CHAPERONE_LLM_API_KEY`.
- `CHAPERONE_GIT_COMMIT` (optional): overrides Git commit SHA stamped into benchmark reports when running from container images without `.git`.
