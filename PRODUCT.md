# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Security Administrators (`super_admin`):** Configure agent identities, register tools, author deterministic authorization policies, inspect runtime health/readiness, and investigate audit/security logs.
- **Human Approvers (`approver`):** Review `REQUIRE_APPROVAL` tool invocations in the Approval Center, inspect redacted parameters and correlation timelines, and approve (with optional immediate execution + verification) or reject pending requests before TTL expiration.
- **Governance Viewers (`viewer`):** Monitor overview metrics, policy rules, security signals, and append-only audit trails without mutating configuration or approving executions.

## Product Purpose

AXLY Chaperone is the administrative security and governance control plane for the AXLY Chaperone AI Agent Security & Governance Gateway. It gives human operators deterministic visibility and control over autonomous AI agents and LLM tool invocations — enforcing default-deny capability policies, human-in-the-loop approval gates, sandboxed tool execution, independent outcome verification, and chained tamper-evident audit logging.

## Positioning

Unlike unconstrained agent orchestrators or simple API proxies, AXLY Chaperone enforces deterministic capability-level governance (`EXPLICIT_DENY > REQUIRE_APPROVAL > ALLOW > DEFAULT_DENY`) where human approvals can never override an explicit deny, raw agent keys are never stored in browser storage or model schemas, and every gateway decision, execution, and independent verification step is recorded in a hash-chained append-only audit trail.

## Operating Context

- Desktop and tablet/mobile operator console accessed over a browser against a FastAPI gateway (`HttpOnly` `chaperone_session` cookie + `X-CSRF-Token` double-submit header).
- Operators switch frequently between live queue triage (Approvals, Security Events), policy authoring with broad-rule risk checking, and deep forensic correlation timelines (Audit Logs).
- High-stakes security actions (disabling active agents, approving/rejecting tool execution, creating broad `ALLOW` rules) require clear warning cues, unambiguous confirmation, and zero-mistake readability across light (default) and dark themes.

## Capabilities and Constraints

- **Frontend-only scope:** React 18, Vite 6, Tailwind CSS 3.4, TanStack Query, React Hook Form + Zod, Recharts, Lucide React. All API endpoints and auth contracts remain unchanged.
- **Verbatim copy:** Keep the tagline `"Safe autonomy. Human control."` and all existing copy, labels, and content verbatim unless copy changes are explicitly approved.
- **Security hygiene:** Never store session tokens, CSRF tokens, or API keys in `localStorage`/`sessionStorage`; keep secret redaction intact (`[REDACTED]`) and preserve one-time agent API key reveal warnings.
- **Tool execution reality:** Explicitly distinguish executable Phase 2 adapters (`file_tool`, `email_tool`, `database_tool`) from policy-evaluation-only tools, and present real paginated totals / fetched audit windows without inventing synthetic data.
- **Immutability semantics:** Policies and agents are enabled/disabled (and policies versioned) rather than deleted to preserve append-only audit integrity.

## Brand Commitments

- **Product name:** AXLY Chaperone (`Security Gateway`)
- **Tagline:** Safe autonomy. Human control.
- **Visual emblem:** Shield-with-checkmark icon lockup (`BrandLogo.jsx`)
- **Themes:** Light mode (default, `Archival Vellum`, persisted via `axly_chaperone_theme`) and Dark mode (`Graphite Vault`).

## Evidence on Hand

- Live API endpoints: `/health`, `/ready`, `/api/v1/auth/{login,session,logout}`, `/api/v1/agents`, `/api/v1/tools`, `/api/v1/policies`, `/api/v1/approvals`, `/api/v1/audit-events`.
- Benchmark & security model docs in `README.md` and `docs/`.
- Note: Backend exposes `/api/v1/audit-events/integrity` and `/api/v1/auth/users` and `AuditEventResponse` hash-chain fields (`chain_seq`, `previous_hash`, `record_hash`), though the frontend contract currently omits `/integrity` and `/auth/users`.

## Product Principles

1. **Deterministic clarity over visual ornament:** Security state (`ALLOW`, `DENY`, `REQUIRE_APPROVAL`, `VERIFIED`, `FAILED`) and risk severity must be unmistakable at a glance without relying on color alone.
2. **Evidence-backed decisions:** Co-locate redacted payloads, policy precedence context, and correlation trails wherever an operator inspects or approves an action.
3. **Fail-safe operational restraint:** High-consequence actions demand deliberate friction and unmistakable status transitions; errors name the cause, error code, and correlation ID.
4. **Honest telemetry:** Never fabricate metrics or fill in missing backend series; state exact pagination and audit-window scope.

## Accessibility & Inclusion

- Meet WCAG 2.1 AA contrast across both dark and light themes, full keyboard completion with visible focus states, semantic landmarks/headings, and respectful `prefers-reduced-motion` support across 360px, 768px, and 1280px viewports.
