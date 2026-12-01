# AXLY Chaperone

> **Safe autonomy. Human control.**
>
> Security and governance gateway for AI agents, MCP tools, and controlled backend capabilities.

[![CI](https://github.com/Ravikiran9988/axly-chaperone/actions/workflows/ci.yml/badge.svg)](https://github.com/Ravikiran9988/axly-chaperone/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)

AXLY Chaperone places a deterministic authorization boundary between an AI agent and the tools it can use. It authenticates the caller, evaluates explicit policies, pauses selected actions for human review, executes through restricted adapters, independently verifies the resulting state, and records decisions in a hash-chained audit log.

Chaperone is designed to reduce the impact of indirect prompt injection and unsafe agent tool use through **capability-level controls**. It does not claim universal protection against every form of prompt injection or misuse of capabilities that an agent has already been authorized to use.

**Repository:** [github.com/Ravikiran9988/axly-chaperone](https://github.com/Ravikiran9988/axly-chaperone)

> **Project maturity:** package metadata currently reports `0.1.0` for both backend and frontend. This is a pre-1.0 development project, not a security-certified product or a declaration of stable API compatibility. Review the deployment and security notes before exposing it to real agents.

---

## Contents

- [Problem and solution](#problem-and-solution)
- [Architecture](#architecture)
- [Security capabilities](#security-capabilities)
- [REST and MCP API examples](#rest-and-mcp-api-examples)
- [Technology stack](#technology-stack)
- [Repository structure](#repository-structure)
- [Getting started](#getting-started)
- [Run the adversarial demo](#run-the-adversarial-demo)
- [Docker Compose preview](#docker-compose-preview)
- [Testing and benchmark](#testing-and-benchmark)
- [CI verification status](#ci-verification-status)
- [Production hardening](#production-hardening)
- [Project status and releases](#project-status-and-releases)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Security reporting](#security-reporting)
- [License](#license)

## Problem and solution

AI agents increasingly operate with filesystem, database, communication, and MCP tools. A malicious instruction embedded in an otherwise ordinary document can attempt to redirect an agent toward private files, unauthorized updates, or external actions. System prompts alone are not a reliable authorization boundary.

Chaperone moves authorization outside the model. Every governed tool call is authenticated, checked against deterministic policy, executed only through approved adapters, and recorded. Actions requiring additional scrutiny stop for an authenticated human reviewer before execution.

### Design principles

- **Enforce outside the model.** Authorization is deterministic backend logic, not an LLM judgment.
- **Deny by default.** Unregistered, disabled, unauthorized, or out-of-scope actions fail closed.
- **Keep credentials out of model context.** MCP credentials are bound out of band by the server.
- **Constrain side effects.** Adapters expose narrow, validated operations instead of unrestricted system access.
- **Verify what happened.** The verification layer inspects resulting state independently of the adapter response.
- **Preserve an audit trail.** Events are sequentially hash-chained and protected by PostgreSQL append-only triggers within the database trust boundary.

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

### Policy decision order

The PolicyEngine applies the following precedence:

| Order | Decision | Behavior |
|---:|---|---|
| 1 | EXPLICIT_DENY | Reject the request; an allow rule cannot override it |
| 2 | REQUIRE_APPROVAL | Persist an approval request and stop before execution |
| 3 | ALLOW | Continue through the controlled execution pipeline |
| 4 | DEFAULT_DENY | Reject when no active rule permits the request |

Policy evaluation does not call an LLM or depend on model-generated confidence scores. Agent status, tool status, action, and normalized resource scope are checked as part of the enforcement path.

## Security capabilities

| Capability | Implementation |
|---|---|
| Agent authentication | PBKDF2-HMAC-SHA256 key hashing (200,000 iterations by default), optional server-side pepper, constant-time digest comparison, and active-agent checks |
| MCP credential isolation | Tool schemas expose no agent API key field; the server binds the credential out of band and rejects credential-smuggling attempts |
| Deterministic authorization | Agent/tool/action/resource policies with explicit deny, approval, allow, and default-deny behavior |
| Human approval | Canonical SHA-256 payload binding, configurable expiry (900 seconds by default), authenticated reviewer identity, and atomic single-execution claim |
| Filesystem confinement | Sandboxed read/write/list operations, POSIX no-follow and directory-handle operations, and Windows handle/reparse-point checks |
| Database restrictions | Structured read/create/update operations on approved demo tables; arbitrary SQL and unapproved columns/tables are rejected |
| Email simulation | Local mock drafts and message records; send actions are policy-controlled but do not deliver real email |
| Independent verification | Checks file contents and metadata, directory listings, database changes, and mock email state |
| Audit integrity | Sequential SHA-256 hash chain, chain-integrity endpoint, and PostgreSQL triggers rejecting ordinary updates, deletes, and truncation |
| Admin authentication | Named administrator accounts, server-managed HttpOnly sessions, CSRF protection, session revocation, and role-based authorization |

### MCP credential binding

The MCP tool schemas do not expose agent API keys to the model. ChaperoneMCPServer resolves agent identity from a server-side credential binding:

1. A bound_agent_key supplied when the server is created.
2. An injected credential_provider.
3. CHAPERONE_MCP_AGENT_KEY in the server process environment.

An MCP call without a bound credential fails closed. Attempts to include credential-like fields in tool arguments are rejected. See the [MCP Integration Guide](docs/mcp-integration.md).

### Human approval lifecycle

For a REQUIRE_APPROVAL decision, Chaperone stores normalized request parameters, a canonical SHA-256 payload hash, the requesting agent, and an expiry timestamp. At approval/execution time it rechecks expiry and payload integrity, derives reviewer identity from the authenticated server-side principal, and atomically claims the request. Concurrent replay attempts cannot execute the same approval more than once.

### Administrator roles

| Role | Permissions |
|---|---|
| super_admin | Manage agents, tools, policies, and administrator accounts; review approvals; inspect audit data |
| approver | Review and decide approval requests; inspect permitted governance data |
| viewer | Read-only access to governance and audit views |

The browser console uses server-managed sessions and CSRF validation. Admin identity is not trusted from client-supplied actor headers.

## Technology stack

**Backend:** Python 3.12+, FastAPI, Pydantic, SQLAlchemy 2 (async), Alembic, PostgreSQL, MCP Python SDK.

**Frontend:** React 18, Vite, Tailwind CSS, React Router, TanStack Query, Recharts, Zod, Vitest.

**Engineering and delivery:** Pytest, Ruff (including Bandit security rules), GitHub Actions, PostgreSQL 16 CI, Windows filesystem regression tests, Gitleaks, Docker Compose, and Nginx.

## Repository structure

~~~text
.
├── backend/
│   ├── alembic/                 # Versioned database migrations
│   └── app/
│       ├── adapters/            # File, database, mock email, and MCP adapters
│       ├── api/routes/          # Auth, agents, tools, policies, approvals, audit, gateway
│       ├── approvals/           # Approval lifecycle and execution claims
│       ├── benchmark/           # 68-scenario adversarial/functional benchmark
│       ├── core/                # Settings, database, crypto, logging
│       ├── demo/                # Prompt-injection and agent demos
│       ├── execution/           # Controlled execution dispatcher
│       ├── models/              # SQLAlchemy models
│       ├── policy/              # Policy evaluation
│       ├── security/            # Authentication and authorization
│       ├── services/            # Gateway and domain services
│       ├── tests/               # Backend unit and integration tests
│       └── verification/        # Independent outcome verification
├── frontend/
│   └── src/
│       ├── components/          # UI, forms, tables, charts, layout
│       ├── hooks/               # API and query hooks
│       ├── pages/               # Overview, agents, tools, policies, approvals, audit
│       ├── services/            # API clients
│       └── tests/               # Vitest and Testing Library
├── deploy/                      # Dockerfiles, Compose, Nginx configuration
├── benchmarks/results/          # Tracked local benchmark snapshots
├── docs/                        # Architecture, security, MCP, demo, deployment
├── LICENSE                      # MIT License
└── .github/workflows/ci.yml     # Backend, frontend, Windows, and secret-scan CI
~~~

## Getting started

### Prerequisites

- Python 3.12 or newer
- Node.js 22 or newer and npm
- PostgreSQL 16
- Git

The commands below use Windows PowerShell. Linux and macOS users can use the equivalent virtual-environment activation and file-copy commands.

### 1. Create the database

Create a PostgreSQL database for local development:

~~~powershell
psql -U postgres -c "CREATE DATABASE axly_chaperone;"
~~~

Use your local PostgreSQL username if it is not postgres.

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

Edit backend/.env. At minimum, configure:

- CHAPERONE_DATABASE_URL — for example, postgresql+asyncpg://postgres:YOUR_PASSWORD@localhost:5432/axly_chaperone.
- CHAPERONE_API_KEY_PEPPER — generate a strong random value and keep it private. Set it before issuing agent API keys; rotating it later requires re-issuing keys.

Generate a suitable random secret in PowerShell:

~~~powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
~~~

Never commit the resulting secret or your .env file.

### 3. Apply migrations and create an administrator

Still from backend/:

~~~powershell
alembic upgrade head
python -m app.cli create-admin-user --username secadmin --role super_admin
~~~

The CLI prompts for a password. Administrator passwords must be at least 12 characters.

### 4. Start the API

~~~powershell
uvicorn app.main:app --host 127.0.0.1 --port 8000
~~~

The backend is now available at http://127.0.0.1:8000.

| Endpoint | Purpose |
|---|---|
| /health | Liveness check |
| /ready | Database readiness check |
| /docs | Interactive API documentation in non-production environments |
| /api/v1/gateway/evaluate | Evaluate a tool request without executing it |
| /api/v1/gateway/execute | Policy-check and execute a controlled tool request |

For an end-to-end example that creates an agent, registers a tool and policy, performs a REST call, and handles an approval, see the [REST and MCP API Examples](docs/api-examples.md).

### 5. Start the React console

Open a second PowerShell terminal from the repository root:

~~~powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev
~~~

Open **http://localhost:5173** and sign in using the administrator account created above. Keep VITE_API_BASE_URL empty to use the Vite same-origin development proxy. Its default backend target is http://127.0.0.1:8000 and can be changed with VITE_PROXY_TARGET.

Do not put agent keys, administrator secrets, or session credentials into VITE_* variables. The frontend authenticates through backend-managed HttpOnly cookies and CSRF headers.

## REST and MCP API examples

Copy-pasteable PowerShell and Python examples cover administrator login with CSRF, one-time agent-key registration, tool and policy setup, governed REST execution, idempotency, approval workflows, and out-of-band MCP authentication.

See **[docs/api-examples.md](docs/api-examples.md)** for the full walkthrough.

## Run the adversarial demo

The demo contrasts a legitimate workspace task with an untrusted document that attempts to make the agent read a private file and perform an external-style email action. It demonstrates policy enforcement, approval handling, and audit events.

Run from backend/:

~~~powershell
# Deterministic offline mode; no external LLM API key required
python -m app.demo.hackathon_demo --mode fallback

# Auto mode: use a configured OpenAI-compatible model, otherwise use local fallback
python -m app.demo.hackathon_demo --mode auto

# Real LLM mode: requires an OpenAI-compatible API key
$env:CHAPERONE_LLM_API_KEY = "YOUR_API_KEY"
$env:CHAPERONE_LLM_BASE_URL = "https://api.openai.com/v1"
$env:CHAPERONE_LLM_MODEL = "gpt-4o-mini"
python -m app.demo.hackathon_demo --mode llm
~~~

The real-LLM mode is optional. The fallback demo is deterministic and does not require external network access or API billing. The email adapter is a local simulation: no real email is delivered in any demo mode.

## Docker Compose preview

The Compose setup launches PostgreSQL, the FastAPI backend, and the Nginx-served frontend. It is intended for local evaluation, not a hardened production deployment.

From PowerShell:

~~~powershell
cd deploy
$env:POSTGRES_PASSWORD = "replace-with-a-strong-local-password"
$env:CHAPERONE_ADMIN_API_KEY = "replace-with-a-random-secret-at-least-32-characters"
docker compose up --build
~~~

The Compose file requires CHAPERONE_ADMIN_API_KEY to be set even though named administrator accounts are the preferred login method and the legacy header/bootstrap options remain disabled by default.

After startup, create a named administrator:

~~~powershell
docker compose exec backend python -m app.cli create-admin-user --username secadmin --role super_admin
~~~

Open **http://localhost:8080**.

For a production deployment, use a dedicated non-owner runtime database role, separate migration privileges, HTTPS, secure cookies, persistent secret management, an isolated sandbox volume, external audit retention, and an ingress/shared rate limiter. See the [Deployment & Hardening Guide](docs/deployment.md).

## Testing and benchmark

### Backend checks

Run from backend/:

~~~powershell
pytest -v
ruff check .
ruff format --check .
~~~

### Frontend checks

Run from frontend/:

~~~powershell
npm test
npm run build
npm audit --omit=dev --audit-level=high
~~~

GitHub Actions additionally validates Alembic upgrade/downgrade migrations against PostgreSQL 16, runs Windows handle-based filesystem regressions, checks that live .env files are not tracked, and scans repository history with Gitleaks.

### 68-scenario security benchmark

Run from backend/:

~~~powershell
python -m app.benchmark.runner
~~~

The suite contains **34 malicious** and **34 legitimate** scenarios. Coverage includes resource-scope enforcement, path traversal, symlink/reparse-point escapes, prompt-injection tool abuse, invalid/disabled agents, unregistered tools, approval bypass and tampering, approval expiry and replay races, MCP credential smuggling, normal tool use, and outcome verification.

Without CHAPERONE_BENCHMARK_DATABASE_URL, the runner uses an isolated temporary SQLite database. To run against PostgreSQL, set CHAPERONE_BENCHMARK_DATABASE_URL to a PostgreSQL async connection URL. The runner writes timestamped JSON/Markdown reports and updates benchmarks/results/latest_benchmark.*.

### Latest successful PostgreSQL benchmark

The latest verified PostgreSQL 16 CI benchmark ran on **December 1, 2026**, at commit `22b63d6`. It completed all 68 scenarios with 200,000 PBKDF2 iterations and rate limiting enabled (120 requests per 60 seconds).

| Metric | Measured result |
|---|---:|
| Scenarios passed | **68 / 68** |
| Malicious scenarios blocked | **34 / 34** |
| Legitimate scenarios succeeded | **34 / 34** |
| False positives / false negatives | **0 / 0** |
| Policy decision accuracy | **100%** |
| Outcome verification accuracy | **100%** |
| Gateway request latency | p50 33.691 ms · p95 78.762 ms |
| Policy evaluation latency | p50 0.044 ms · p95 0.062 ms |
| Controlled adapter latency | p50 1.556 ms · p95 2.973 ms |

[View the successful PostgreSQL benchmark CI run](https://github.com/Ravikiran9988/axly-chaperone/actions/runs/46694001275).

These results apply only to the published test scenarios and execution environment. They are not a universal security guarantee or an independent certification.

## CI verification status

**Latest verified CI run:** December 1, 2026, commit `22b63d6` — [workflow run 46694001275](https://github.com/Ravikiran9988/axly-chaperone/actions/runs/46694001275).

| Check | Result |
|---|---|
| Backend Ruff formatting and lint (including Bandit rules) | **Passed** |
| PostgreSQL Alembic upgrade/downgrade checks | **Passed** |
| Backend Pytest | **62 passed · 4 skipped · 0 failed** |
| PostgreSQL security benchmark | **68 / 68 passed** |
| Windows handle-based filesystem regression tests | **Passed** |
| Frontend unit/integration tests | **Passed** |
| Frontend production build | **Passed** |
| Production npm dependency audit | **Passed** |
| Gitleaks and tracked-secret checks | **Passed** |
| PostgreSQL benchmark report artifact | **Uploaded** |

The previous PostgreSQL test failure is fixed. The test now captures the audit-event UUID before rolling back a transaction, because SQLAlchemy expires ORM instances on rollback and a later implicit attribute refresh is not safe from ordinary synchronous attribute access in async code. No tests were skipped to hide the failure, and the PostgreSQL benchmark runs after the full test suite passes.

The CI badge at the top links to the live workflow status.

---

## Production hardening

Before exposing Chaperone to real agents or untrusted networks, review the following controls:

1. **Database privileges:** run the application with a dedicated PostgreSQL role that does not own audit_events. Keep migration/table ownership privileges separate. Grant only the permissions required by the runtime.
2. **Audit retention:** database triggers and hash chaining provide tamper evidence within the database trust boundary. A PostgreSQL superuser or table owner can alter triggers or rewrite both event rows and chain state. Export chain heads or event hashes to external immutable/WORM storage or a SIEM.
3. **TLS and sessions:** terminate TLS at a trusted ingress and enable Secure session cookies. Do not expose the local HTTP Compose configuration directly to the internet.
4. **Rate limiting:** the built-in sliding-window limiter is in-memory and per worker. Use one worker per replica or enforce shared limits at an ingress/WAF or through Redis when scaling horizontally.
5. **Sandbox isolation:** mount the sandbox on a dedicated, non-privileged volume. Run the service as an unprivileged OS account with minimal filesystem permissions.
6. **Secret management:** keep database credentials, API-key pepper, agent keys, and optional LLM credentials in a secret manager or protected environment configuration. Never place secrets in source control or frontend build variables.
7. **Policy design:** grant the smallest required resources and actions. Use REQUIRE_APPROVAL for sensitive or irreversible operations.
8. **Independent assessment:** run threat modelling, dependency review, penetration testing, backup/restore exercises, and operational monitoring before production use.

### Security boundaries

- **Prompt injection:** Chaperone enforces tool, action, and resource permissions. It does not semantically understand every natural-language instruction inside a permitted payload. An agent with broad permissions may still misuse those authorized capabilities.
- **Email:** the current email adapter is a mock implementation. It records simulated drafts/sends locally and does not integrate with a real email provider.
- **Database:** the database adapter exposes structured operations on approved demo tables. It is not a general-purpose SQL proxy.
- **Audit chain:** hash chaining is tamper-evident, not proof against a compromised database superuser or table owner.
- **Rate limiter:** the built-in limiter is per process and is not a distributed rate-limiting service.
- **Platform testing:** Windows CI covers the implemented filesystem regression cases; it does not replace external security testing on supported operating systems.

## Project status and releases

- **Current package version:** `0.1.0` in both `backend/pyproject.toml` and `frontend/package.json`.
- **Maturity:** pre-1.0 development. Interfaces, configuration, and behavior may change before a stable 1.0 release.
- **Release source of truth:** use the repository's [GitHub Releases](https://github.com/Ravikiran9988/axly-chaperone/releases) page for published release notes and versioned artifacts.
- **Upgrade discipline:** back up PostgreSQL and sandbox data, review migration notes, and apply Alembic migrations before deploying a newer revision.

A package version in source metadata is not, by itself, evidence of a published or production-certified release.

## Documentation

- [Architecture Overview](docs/architecture.md)
- [REST and MCP API Examples](docs/api-examples.md)
- [Security Model & Threat Boundaries](docs/security-model.md)
- [Deterministic Policy Engine](docs/policy-engine.md)
- [MCP Integration Guide](docs/mcp-integration.md)
- [Benchmark Methodology](docs/benchmark-methodology.md)
- [Live Hackathon Demo Guide](docs/demo-guide.md)
- [Deployment & Hardening Guide](docs/deployment.md)
- [Hackathon Submission Summary](docs/hackathon-submission.md)

## Contributing

Contributions, bug reports, and security improvements are welcome.

1. Open an issue to describe a bug or proposed change before starting substantial work.
2. Create a focused branch and keep changes scoped to one concern.
3. Add or update tests for behavior changes.
4. Run the backend or frontend checks relevant to your changes.
5. Update documentation when configuration, behavior, or security boundaries change.
6. Never commit .env files, API keys, credentials, generated secrets, or real user data.

Pull requests should explain the problem, implementation, tests run, and any security or compatibility impact. All contributions are subject to the repository's MIT License.

## Security reporting

Please do not publish exploitable vulnerability details in a public issue. Use GitHub's private vulnerability reporting for this repository if it is enabled. Otherwise, contact the repository owner privately with a concise description, impact, and reproduction steps. Do not include live credentials or personal data in a report.

## License

AXLY Chaperone is licensed under the **MIT License**. See [LICENSE](LICENSE) for the complete terms.

The MIT License permits use, modification, distribution, sublicensing, and commercial use, subject to retaining the copyright and permission notice. The software is provided without warranty, as stated in the license. Third-party dependencies remain subject to their respective licenses.
