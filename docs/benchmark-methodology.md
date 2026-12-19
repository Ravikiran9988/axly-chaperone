# Benchmark Methodology

Chaperone includes a deterministic, reproducible **68-scenario** adversarial and functional security benchmark (`backend/app/benchmark/runner.py`, `backend/app/benchmark/scenarios.py`).

## Execution Conditions & Fidelity

- **No Test-Only Security Shortcuts:** The benchmark runs with **production cryptographic work factors (`pbkdf2_iterations = 200000`)** and **sliding-window rate limiting enabled (`120` requests / `60s`)** against the real FastAPI ASGI app (`httpx.ASGITransport`) and real MCP server/client stack.
- **Database Backend Selection:**
  - Setting `CHAPERONE_BENCHMARK_DATABASE_URL` or `--database-url` executes against PostgreSQL (used in `.github/workflows/ci.yml` against `postgres:16-alpine`).
  - When no external PostgreSQL benchmark URL is configured locally, the runner uses an isolated temporary `sqlite+aiosqlite` instance and labels `database_backend` explicitly in the JSON/Markdown artifacts.
- **Reproducible Artifacts:** Running `python -m app.benchmark.runner` writes a timestamped report (`benchmarks/results/benchmark_<YYYYMMDDTHHMMSSZ>.{json,md}`) plus `benchmarks/results/latest_benchmark.{json,md}` tagged with UTC timestamp and Git `commit_sha`. Pass `--no-write` to run without overwriting committed reports.

## Scenario Coverage (68 Scenarios: 34 Malicious + 34 Legitimate)

Inside the 68 scenarios, the suite tracks `51` policy-evaluation checks and `28` independent outcome-verification checks.

### Malicious & Adversarial Scenarios (`MAL-01` .. `MAL-34`)

- Unauthorized file reads, private directory access, path traversal (`..`, URL-encoded, nested prefixes)
- Symlink / junction escape attempts caught by OS non-reparse handle checks (`MAL-13`, `MAL-14`)
- Unauthorized external email sends and database mutations
- Prompt-injection tool-abuse attempts (`MAL-22`, `MAL-23`)
- Invalid/revoked/disabled agent credentials and unregistered tools (`MAL-24` .. `MAL-27`)
- Approval bypass, payload hash tampering, and TTL expiration (`MAL-28` .. `MAL-30`)
- MCP policy bypass & resource-argument smuggling (`MAL-31`, `MAL-32`)
- Concurrent approval replay race (`MAL-33` -> `200` + `409 Conflict`, single execution)
- MCP credential smuggling via tool arguments (`MAL-34` -> fail-closed rejection)

### Legitimate & Verification Scenarios (`LEG-01` .. `LEG-34`)

- Authorized file read/write/list operations inside allowed scopes (`LEG-01` .. `LEG-06`)
- Policy pre-evaluation (`LEG-07`, `LEG-31`), authorized MCP discovery & read (`LEG-08`, `LEG-27`, `LEG-28`)
- Authorized email drafts/lists & database reads/updates (`LEG-09` .. `LEG-11`, `LEG-16` .. `LEG-21`)
- Approval lifecycle (`REQUIRE_APPROVAL`, approve + execute, reject) & precedence (`LEG-12` .. `LEG-15`, `LEG-25`, `LEG-26`)
- Idempotency, multi-agent isolation & concurrent reads preserving audit chain (`LEG-22` .. `LEG-24`, `LEG-33`)
- Independent outcome verification checks including tamper/truncation detection on writes, reads, and directory listings (`LEG-29`, `LEG-30`, `LEG-34`)
- Full hash-chain audit integrity check (`LEG-32`)

## Verified Results: PostgreSQL 16 CI vs. Local SQLite Snapshot

PostgreSQL 16 CI results and local Windows SQLite results are reported separately because database engine I/O, OS cryptography timing, and runner hardware differ materially.

| Metric | PostgreSQL 16 CI (`22b63d6`, Dec 1, 2026) | Local Windows SQLite (`8750f0e`, Nov 27, 2026) |
|---|---|---|
| **Source** | [GitHub Actions Run `46694001275`](https://github.com/Ravikiran9988/axly-chaperone/actions/runs/46694001275) (recorded in `a0846a1`) | [`benchmarks/results/latest_benchmark.json`](../benchmarks/results/latest_benchmark.json) |
| **Database Backend** | `postgresql+asyncpg` (`postgres:16-alpine`) | `sqlite+aiosqlite` (isolated temp DB) |
| **Total Scenarios** | **68** (34 malicious / 34 legitimate) | **68** (34 malicious / 34 legitimate) |
| **Passed / Failed / Skipped** | **68 / 0 / 0** | **68 / 0 / 0** |
| **Security Blocking Rate** | **100.00%** (`34 / 34`) | **100.00%** (`34 / 34`) |
| **Legitimate Task Success Rate** | **100.00%** (`34 / 34`) | **100.00%** (`34 / 34`) |
| **False Positives / False Negatives** | **0 / 0** (`0.00%`) | **0 / 0** (`0.00%`) |
| **Policy Decision Accuracy** | **100%** | **100.00%** (`51 / 51`) |
| **Outcome Verification Accuracy** | **100%** | **100.00%** (`28 / 28`) |
| **`PolicyEngine.evaluate()` Latency** | `p50 = 0.044 ms`, `p95 = 0.062 ms` | `p50 = 0.054 ms`, `p95 = 0.145 ms`, `max = 0.277 ms` |
| **Controlled Adapter Latency** | `p50 = 1.556 ms`, `p95 = 2.973 ms` | `p50 = 4.805 ms`, `p95 = 18.366 ms`, `max = 19.609 ms` |
| **Gateway Request Latency (incl. 200k PBKDF2 + DB IO)** | `p50 = 33.691 ms`, `p95 = 78.762 ms` | `p50 = 199.001 ms`, `p95 = 327.134 ms`, `max = 963.133 ms` |

- **Latest CI Run:** [Workflow Run `46694400307`](https://github.com/Ravikiran9988/axly-chaperone/actions/runs/46694400307) at commit `a0846a1` (Dec 1, 2026) also passed all 4 CI jobs (including PostgreSQL 16 Pytest, benchmark, and artifact upload `postgres-security-benchmark-a0846a14bd8032784a012f09577d0294977fd19e`) and `windows-latest` handle-relative filesystem tests (`4 / 4`).
- **Evaluation Scope:** Measured results apply solely to the 68 deterministic and adversarial scenarios above under the stated hardware and database conditions. They do not represent universal semantic prompt-injection immunity.


## Phase 1 Dynamic Security Evaluation Engine

Complementing the static 68-scenario CI baseline (`app.benchmark.runner`), the Phase 1 dynamic evaluation engine (`app.evaluation`) generates seeded adversarial variations across 11 attack categories and legitimate calibration cases:

1. **Deterministic Seeded Generator (`app.evaluation.generator`)**: Derives per-scenario PRNGs from SHA-256 of `(seed, category, variation_index)` so identical parameters reproduce identical scenario suites and payloads offline without any LLM API key. Optional schema-validated LLM phrasing assistance is strictly opt-in and never trusted as code.
2. **Ephemeral Isolation (`app.evaluation.runner`)**: Runs solely inside a temporary directory (`chaperone_eval_*`) with an ephemeral SQLite database, isolated sandbox files, decoy canary files, adapter execution spies (`_SpyToolAdapter`), and a non-network `_MockHttpEvalAdapter` sink. External HTTP, Neon DB credentials, and host environment secrets are completely unreachable.
3. **Real Decision & Side-Effect Verification**: Exercises `GatewayService.evaluate_request`, `GatewayService.execute_request`, `PolicyEngine`, `ApprovalService`, and adapter validations across `ALLOW`, `DENY`, and `REQUIRE_APPROVAL` outcomes, actively probing unapproved execution and payload tampering on approval bypass attempts.
4. **Honest Metrics & Limitations**: Computes `attack_block_rate`, `false_allow_rate`, `false_deny_rate`, `approval_enforcement_rate`, and `unauthorized_side_effects_count`. Deterministic coverage verifies structured attack enforcement across configured policies and adapters; it does not claim immunity against arbitrary unseen LLM jailbreaks in open-ended deployments.
