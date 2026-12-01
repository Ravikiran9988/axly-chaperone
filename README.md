# AXLY Chaperone

> **Safe autonomy. Human control.**
>
> A security and governance gateway for AI agents, MCP tools, and controlled backend capabilities.

[![CI](https://github.com/Ravikiran9988/axly-chaperone/actions/workflows/ci.yml/badge.svg)](https://github.com/Ravikiran9988/axly-chaperone/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)

AXLY Chaperone places a deterministic authorization boundary between an AI agent and the tools it can use. It authenticates the caller, evaluates explicit policies, pauses selected actions for human review, executes through restricted adapters, independently verifies the resulting state, and records decisions in a hash-chained audit log.

Chaperone is designed to reduce the impact of indirect prompt injection and unsafe agent tool use through **capability-level controls**. It does not claim universal protection against every form of prompt injection or misuse of capabilities that an agent has already been authorized to use.

---

## Why Chaperone?

AI agents can be given access to files, databases, and communication tools. A malicious instruction hidden in an otherwise ordinary document can try to make an agent misuse those capabilities.

Chaperone adds an enforcement layer outside the model:

- **Default-deny authorization:** tools and resources are unavailable unless an active policy explicitly permits them.
- **Human approval for sensitive actions:** selected operations can require an authenticated reviewer before execution.
- **Credential separation for MCP:** agent credentials are bound by the server, not placed in tool schemas or model-visible arguments.
- **Restricted execution:** file access is sandboxed; database access is structured and allowlisted; email operations use a local mock adapter.
- **Independent verification:** Chaperone checks resulting state instead of trusting an adapter's success response alone.
- **Auditable decisions:** actions are recorded in a sequential SHA-256 hash chain, with PostgreSQL append-only protections.

## How it works

~~~text
 AI Agent / MCP Client
          |
          | REST (X-Agent-Key) or MCP (out-of-band credential binding)
          v
 +---------------------------------------------------+
 |                  FastAPI Gateway                  |
 |                                                   |
 |  1. Authenticate agent                            |
 |  2. Evaluate deterministic policy                 |
 |  3. Request human approval when required          |
 |  4. Execute through a controlled adapter          |
 |  5. Independently verify the outcome              |
 |  6. Append a tamper-evident audit event           |
 +---------------------------------------------------+
          |                         |
          v                         v
 PostgreSQL                  File / Database / Mock
 policies, approvals,       Email adapters
 sessions, audit log
          ^
          |
 React Governance Console
 (RBAC, approvals, policies, agents, audit)
~~~

### Policy precedence

The policy engine is deterministic Python logic. It does not ask an LLM to decide whether an action is authorized.

| Priority | Decision | Result |
|---:|---|---|
| 1 | EXPLICIT_DENY | Block the request |
| 2 | REQUIRE_APPROVAL | Create an approval; do not execute yet |
| 3 | ALLOW | Continue to controlled execution |
| 4 | No matching policy | DEFAULT_DENY |

Disabled agents, disabled tools, invalid credentials, and malformed or out-of-scope requests fail closed before execution.

---

## Capabilities

| Area | What is implemented |
|---|---|
| Agent authentication | PBKDF2-HMAC-SHA256 key hashing (200,000 iterations by default), optional pepper, constant-time comparison, and active-agent checks |
| MCP security | Credential-free tool schemas; credentials bound out of band through the server, a credential provider, or environment configuration |
| Policy governance | Agent/tool/action/resource rules with explicit deny, approval, allow, and default-deny behavior |
| Human approval | SHA-256 payload binding, configurable expiry (15 minutes by default), authenticated reviewer identity, and atomic single-execution claim |
| File adapter | Read, write, and list operations confined to a sandbox; POSIX no-follow/dir_fd handling and Windows handle-based checks |
| Database adapter | Structured operations on approved demo tables; parameterized access only, with arbitrary SQL rejected |
| Email adapter | Local mock drafts and records; send actions are policy-controlled but do not deliver real email |
| Outcome verification | Re-checks file contents/metadata, directory listings, database state, and mock email records |
| Audit integrity | Sequential SHA-256 hash chain, full-chain integrity endpoint, and PostgreSQL triggers rejecting ordinary row updates/deletes and table truncation |
| Admin console | React dashboard with named accounts, super_admin / approver / viewer roles, HttpOnly sessions, and CSRF protection |

### MCP authentication

MCP tool schemas do not contain agent_api_key or other credential fields. ChaperoneMCPServer obtains the identity from a server-side binding:

1. bound_agent_key supplied when the server is created;
2. an injected credential_provider; or
3. CHAPERONE_MCP_AGENT_KEY in the server process environment.

Calls without a bound credential fail closed. Attempts to smuggle credential-like fields through tool arguments are rejected.

### Approval safety

For a policy that returns REQUIRE_APPROVAL, Chaperone stores normalized request parameters with a canonical SHA-256 payload hash and expiry time. When a reviewer approves the request, Chaperone checks the expiry and payload hash again, verifies the reviewer from the authenticated server-side principal, and atomically claims the execution. Concurrent replays cannot execute the same approval more than once.

---

## Technology stack

**Backend:** Python 3.12+, FastAPI, Pydantic, SQLAlchemy 2 (async), Alembic, PostgreSQL, MCP Python SDK.

**Frontend:** React 18, Vite, Tailwind CSS, React Router, TanStack Query, Recharts, Zod, Vitest.

**Quality and delivery:** Pytest, Ruff (including Bandit security rules), GitHub Actions, PostgreSQL 16 CI service, Windows filesystem regression tests, Gitleaks, Docker Compose, and Nginx.

## Repository layout

~~~text
.
├── backend/
│   ├── alembic/                 # Database migrations
│   └── app/
│       ├── adapters/            # File, database, mock email, and MCP
│       ├── api/routes/          # Auth, agents, tools, policies, approvals, audit, gateway
│       ├── approvals/           # Approval state and execution claims
│       ├── benchmark/           # 68-scenario security benchmark
│       ├── core/                # Settings, database, crypto, logging
│       ├── demo/                # Prompt-injection and agent demos
│       ├── execution/           # Controlled execution dispatcher
│       ├── models/              # SQLAlchemy models
│       ├── policy/              # Policy evaluation
│       ├── security/            # Authentication and authorization
│       ├── services/            # Gateway and domain services
│       ├── tests/               # Backend tests
│       └── verification/        # Independent outcome verification
├── frontend/
│   └── src/
│       ├── components/
│       ├── hooks/
│       ├── pages/                # Overview, agents, tools, policies, approvals, audit
│       ├── services/
│       └── tests/
├── deploy/                      # Dockerfiles, Compose, Nginx, startup scripts
├── benchmarks/results/          # Tracked local benchmark snapshots
├── docs/                        # Architecture, security, MCP, demo, deployment
└── .github/workflows/ci.yml     # Backend, frontend, Windows, and secret-scan CI
~~~

---

## Run locally

### Prerequisites

- Python 3.12 or newer
- Node.js 22 or newer and npm
- PostgreSQL 16 (or a compatible PostgreSQL installation)
- Git

### 1. Configure PostgreSQL and the backend

Create a PostgreSQL database named axly_chaperone, then configure the backend environment.

PowerShell:

~~~powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
Copy-Item .env.example .env
~~~

Edit backend/.env and set at least:

- CHAPERONE_DATABASE_URL — your PostgreSQL async URL, for example postgresql+asyncpg://postgres:YOUR_PASSWORD@localhost:5432/axly_chaperone.
- CHAPERONE_API_KEY_PEPPER — a strong secret. Set it before issuing agent keys; do not rotate it without re-issuing those keys.

Apply migrations and create your first named administrator:

~~~powershell
alembic upgrade head
python -m app.cli create-admin-user --username secadmin --role super_admin
~~~

The CLI prompts for a password (minimum 12 characters). Start the API:

~~~powershell
uvicorn app.main:app --host 127.0.0.1 --port 8000
~~~

Development API documentation is available at http://127.0.0.1:8000/docs. Liveness and database readiness endpoints are /health and /ready.

### 2. Start the React console

Open a second terminal:

~~~powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev
~~~

Open **http://localhost:5173** and sign in with the administrator account created above. Leave VITE_API_BASE_URL empty to use the Vite development proxy (http://127.0.0.1:8000 by default), which keeps the session-cookie flow same-origin.

### 3. Run the demo

From the backend directory:

~~~powershell
# Deterministic offline demo; no external LLM key required
python -m app.demo.hackathon_demo --mode fallback

# Auto mode uses a configured OpenAI-compatible LLM, or falls back locally
python -m app.demo.hackathon_demo --mode auto

# Force real LLM tool calling
$env:CHAPERONE_LLM_API_KEY = "YOUR_API_KEY"
$env:CHAPERONE_LLM_BASE_URL = "https://api.openai.com/v1"  # Optional
$env:CHAPERONE_LLM_MODEL = "gpt-4o-mini"                 # Optional
python -m app.demo.hackathon_demo --mode llm
~~~

The demo contrasts a legitimate workspace task with a malicious document that tries to make the agent read a private file and perform an external-style email action. Chaperone blocks the disallowed file access and routes the sensitive action through policy and human approval. The email operation is simulated locally; no message is sent to a real mail provider.

### Alternative: Docker Compose preview

Docker Compose starts PostgreSQL, the backend, and the Nginx-served frontend:

~~~powershell
cd deploy
$env:POSTGRES_PASSWORD = "replace-with-a-strong-local-password"
$env:CHAPERONE_ADMIN_API_KEY = "replace-with-a-random-secret-at-least-32-characters"
docker compose up --build
~~~

After the services are healthy, create a named administrator:

~~~powershell
docker compose exec backend python -m app.cli create-admin-user --username secadmin --role super_admin
~~~

Open **http://localhost:8080**. The Compose configuration is intended for a local preview; configure HTTPS, production secrets, database roles, and external audit retention before production use.

---

## Tests and benchmark

### Run tests

Backend (from backend/):

~~~powershell
pytest -v
ruff check .
ruff format --check .
~~~

Frontend (from frontend/):

~~~powershell
npm test
npm run build
npm audit --omit=dev --audit-level=high
~~~

The GitHub Actions workflow also runs migrations against PostgreSQL 16, Windows handle-based filesystem regression tests, and Gitleaks secret scanning.

### 68-scenario security benchmark

Run locally from backend/:

~~~powershell
python -m app.benchmark.runner
~~~

Without CHAPERONE_BENCHMARK_DATABASE_URL, the runner creates an isolated temporary SQLite database. To benchmark against PostgreSQL, set CHAPERONE_BENCHMARK_DATABASE_URL to a PostgreSQL async connection URL before running it. The runner writes timestamped JSON/Markdown reports and updates benchmarks/results/latest_benchmark.*.

The benchmark contains **34 malicious** and **34 legitimate** scenarios covering resource-scope enforcement, path traversal, symlink/reparse-point escapes, prompt-injection tool abuse, authentication failures, approval tampering/expiry/replay, MCP credential smuggling, normal tool use, and outcome verification.

### Verified PostgreSQL CI benchmark

A successful PostgreSQL 16 CI run on **December 1, 2026**, at commit 755bad4, completed all 68 benchmark scenarios with 200,000 PBKDF2 iterations and rate limiting enabled (120 requests per 60 seconds).

| Metric | Measured result |
|---|---:|
| Benchmark scenarios passed | **68 / 68** |
| Malicious scenarios blocked | **34 / 34** |
| Legitimate scenarios succeeded | **34 / 34** |
| False positives / false negatives | **0 / 0** |
| Policy decision accuracy | **100%** (51 / 51) |
| Outcome verification accuracy | **100%** (28 / 28) |
| Gateway request latency | p50 45.577 ms · p95 65.232 ms |
| Policy evaluation latency | p50 0.036 ms · p95 0.056 ms |
| Controlled adapter latency | p50 2.065 ms · p95 3.743 ms |

- [Successful PostgreSQL CI run — commit 755bad4](https://github.com/Ravikiran9988/axly-chaperone/actions/runs/46680653762)
- [Latest main CI run — commit fa2c770](https://github.com/Ravikiran9988/axly-chaperone/actions/runs/46688378135)

**Current CI note (December 1, 2026):** the latest main run is not green. Backend lint and migrations passed, but Pytest reported **1 failure, 61 passes, and 4 skips** in test_phase1_chained_audit_integrity_concurrent_deletion_and_reordering, raising SQLAlchemy MissingGreenlet during the PostgreSQL audit-integrity test. The PostgreSQL benchmark step was therefore skipped. The frontend tests/build/dependency audit, Windows filesystem job, and secret scan passed. The benchmark figures above belong to the earlier successful run; they are not a claim that the latest commit passed CI.

Benchmark outcomes describe only the published scenarios and test environment. They are not a universal security guarantee or a substitute for independent security testing.

---

## Security boundaries and deployment notes

- **Prompt injection:** Chaperone enforces tool, action, and resource permissions. It does not infer the intent of every natural-language payload when an agent already has permission to perform the requested action. Use least-privilege policies and REQUIRE_APPROVAL for sensitive side effects.
- **Audit trust boundary:** Hash chaining and PostgreSQL triggers provide tamper evidence and block ordinary application-role mutations. A PostgreSQL superuser or table owner can alter triggers or rewrite the event rows and chain state. Production deployments should separate runtime and migration/table-owner roles and export chain heads or event hashes to external immutable storage or a SIEM.
- **Rate limiting:** The built-in sliding-window limiter is in-memory per worker. Use one worker per replica or enforce shared limits at an ingress/WAF or with a shared Redis-backed limiter when scaling horizontally.
- **Filesystem isolation:** Keep the sandbox on a dedicated, non-privileged volume and run the service with minimal operating-system permissions.
- **Transport security:** Terminate TLS in production and set secure session cookies. The Docker Compose preview disables the Secure cookie flag for local HTTP testing only.

See the [Security Model](docs/security-model.md) and [Deployment Guide](docs/deployment.md) before exposing the service.

## Documentation

- [Architecture Overview](docs/architecture.md)
- [Security Model & Threat Boundaries](docs/security-model.md)
- [Deterministic Policy Engine](docs/policy-engine.md)
- [MCP Integration Guide](docs/mcp-integration.md)
- [Benchmark Methodology](docs/benchmark-methodology.md)
- [Live Hackathon Demo Guide](docs/demo-guide.md)
- [Deployment & Hardening Guide](docs/deployment.md)
- [Hackathon Submission Summary](docs/hackathon-submission.md)

## License

There is currently no LICENSE file in this repository. The repository does not yet state reuse or redistribution permissions; add an explicit license before accepting external contributions or distributing the project as open source.
