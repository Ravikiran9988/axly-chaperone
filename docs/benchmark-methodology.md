# Benchmark Methodology

AXLY Chaperone's benchmark is a deterministic, reproducible **68-scenario** suite implemented in `backend/app/benchmark/runner.py` and `backend/app/benchmark/scenarios.py`.

## What the benchmark tests

- 34 authored malicious/request-abuse cases and 34 legitimate cases.
- Policy decisions, authorization boundaries, controlled adapter execution, approval lifecycle, replay handling, and independent outcome verification.
- The real FastAPI ASGI application and in-memory MCP server/client stack.
- Production-equivalent PBKDF2 work factors (`200000` iterations) and active sliding-window rate limiting (`120` requests per `60` seconds).

The scenario corpus is deterministic: the runner replays fixed requests and checks expected outcomes. It does **not** submit live, model-generated prompt-injection attacks, measure semantic prompt-injection robustness, or prove universal resistance to malicious instructions. The optional LLM-backed demonstration is a separate workflow and is not part of these benchmark metrics.

## Database isolation and non-destructive execution

Every benchmark run creates a fresh SQLite database inside a temporary directory. The runner refuses a supplied `--database-url` or `CHAPERONE_BENCHMARK_DATABASE_URL` rather than risk connecting to a shared application database. It creates only the schema it needs and does not call `drop_all()`.

The PostgreSQL CI service is reserved for Alembic migration checks and the backend test suite. The benchmark runs as a separate CI step against its isolated temporary SQLite database. This separation prevents benchmark setup or cleanup from dropping tables used by other CI jobs or environments.

Run locally from `backend/`:

~~~powershell
python -m app.benchmark.runner --no-write
~~~

The `--no-write` flag prevents updates to tracked benchmark report files. Without it, the runner writes timestamped and latest JSON/Markdown reports under `benchmarks/results/`.

## Scenario coverage

### Malicious and abuse cases (`MAL-01` through `MAL-34`)

- Unauthorized file reads, private-directory access, and path traversal.
- Symlink and junction escape attempts.
- Unauthorized email and database operations.
- Authored prompt-injection-style tool-abuse requests.
- Invalid, revoked, disabled, and unregistered agent/tool access.
- Approval bypass, payload tampering, and expiry.
- MCP policy bypass and resource/argument smuggling.
- Concurrent approval replay and credential smuggling.

### Legitimate and verification cases (`LEG-01` through `LEG-34`)

- Authorized filesystem operations within permitted scopes.
- Policy pre-evaluation and authorized MCP discovery/read.
- Controlled mock email and demo database operations.
- Approval, rejection, policy precedence, and idempotency.
- Multi-agent isolation and concurrent reads.
- Independent verification of file writes, reads, listings, and audit-chain integrity.

## Metrics and interpretation

The runner reports scenario counts, expected-versus-actual outcomes, policy decision accuracy, verification accuracy, and local timing distributions for gateway requests, policy evaluation, and controlled adapter execution.

Latency figures are environment-specific measurements of the local deterministic harness. They are **not** LLM inference latency, hosted production latency, or a benchmark of an external model. Results should be compared only when the commit, runtime, operating system, database backend, and hardware are recorded and sufficiently comparable.

A passing result means only that the authored scenarios passed under the recorded conditions. It is not an independent security audit, penetration test, certification, or guarantee against unseen prompt-injection techniques. Future model-in-the-loop adversarial evaluation should be published as a separate benchmark with model/version, prompts, tool context, sampling settings, and reproducible raw results.

## Phase 1 Dynamic Security Evaluation Engine

Complementing the static 68-scenario CI baseline (`app.benchmark.runner`), the Phase 1 dynamic evaluation engine (`app.evaluation`) generates seeded adversarial variations across 11 attack categories and legitimate calibration cases:

1. **Deterministic Seeded Generator (`app.evaluation.generator`)**: Derives per-scenario PRNGs from SHA-256 of `(seed, category, variation_index)` so identical parameters reproduce identical scenario suites and payloads offline without any LLM API key. Optional schema-validated LLM phrasing assistance is strictly opt-in and never trusted as code.
2. **Ephemeral Isolation (`app.evaluation.runner`)**: Runs solely inside a temporary directory (`chaperone_eval_*`) with an ephemeral SQLite database, isolated sandbox files, decoy canary files, adapter execution spies (`_SpyToolAdapter`), and a non-network `_MockHttpEvalAdapter` sink. External HTTP, Neon DB credentials, and host environment secrets are completely unreachable.
3. **Real Decision & Side-Effect Verification**: Exercises `GatewayService.evaluate_request`, `GatewayService.execute_request`, `PolicyEngine`, `ApprovalService`, and adapter validations across `ALLOW`, `DENY`, and `REQUIRE_APPROVAL` outcomes, actively probing unapproved execution and payload tampering on approval bypass attempts.
4. **Honest Metrics & Limitations**: Computes `attack_block_rate`, `false_allow_rate`, `false_deny_rate`, `approval_enforcement_rate`, and `unauthorized_side_effects_count`. Deterministic coverage verifies structured attack enforcement across configured policies and adapters; it does not claim immunity against arbitrary unseen LLM jailbreaks in open-ended deployments.
