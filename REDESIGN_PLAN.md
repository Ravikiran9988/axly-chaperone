# REDESIGN_PLAN.md — AXLY Chaperone

> **Branch:** `redesign/impeccable` (branched from `main` @ `cea133c`)  
> **Scope:** Frontend only (`frontend/`). Backend, API contracts, auth logic, and `.env` files remain untouched.  
> **Size Mode:** 10 screens detected (> 4) → Keep all 3 checkpoints (Checkpoint 1, Checkpoint 2, Checkpoint 3).

---

## Phase 0: Identity, Safety, Baseline & Frozen Contract

### 1. Detected Project Brief (Confirmed at Checkpoint 1)
- **Name:** **AXLY Chaperone** (`axly-chaperone-frontend`, `README.md`, `index.html`, `BrandLogo.jsx`)
- **Category:** AI Agent Security & Governance Gateway — Administrative Control Plane
- **Audience:** Security administrators, SecOps leads, human approvers, and governance viewers overseeing autonomous AI agents and LLM tool invocations (`super_admin`, `approver`, `viewer` RBAC roles)
- **Tagline:** `"Safe autonomy. Human control."` *(kept verbatim)*
- **Existing Brand Assets to Keep:**
  - `BrandLogo.jsx` inline SVG shield-with-checkmark icon + `"AXLY Chaperone"` / `"Security Gateway"` lockup
  - Theme storage key `axly_chaperone_theme` in `ThemeContext.jsx`
  - All existing copy, labels, and form validation rules kept verbatim unless copy edits are explicitly approved separately
- **Frontend Stack:** React 18.3.1, Vite 6.4.6, Tailwind CSS 3.4.19 (`darkMode: 'class'`), React Router DOM 7.18.7, TanStack React Query 5.108.4, Axios 1.21.1, React Hook Form 7.92.0 + Zod 4.6.7 + `@hookform/resolvers`, Recharts 2.15.4, Lucide React 0.468.0, Vitest 2.1.9 + Testing Library + jsdom
- **Supported Themes:** Light (default, `Archival Vellum` without `.dark`, updated per user direction at Checkpoint 3) and Dark (`Graphite Vault`, `html.dark`)
- **Screens Behind Login:** 9 of 10 routes are wrapped in `ProtectedRoute` (`/` through `/settings`). Tested in browser via `redesign-verify/` Playwright route interception against mocked schema-faithful API fixtures (no auth code modifications, no created accounts, no real user data).

### 2. Safety & Git Status
- Clean working tree confirmed on `main` (`cea133c`).
- Created and checked out `redesign/impeccable`.
- Host ports `5173` and `8000` belong to a separate app (`AXLY Gateway`) and are never touched; verification uses port `4173` (`vite preview`) and `5174` (`vite` dev) with `VITE_PROXY_TARGET=http://127.0.0.1:59999`.

### 3. Baseline Results (Captured 2026-12-01)
| Check | Command / Tool | Outcome | Notes |
|---|---|---|---|
| Dependencies | `npm --prefix frontend ls --depth=0` & `npm --prefix frontend ci --dry-run` | **Passed** | Clean dependency tree; `dist/` = 1,078.5 KB raw (295.7 KB gzip; `vendor-charts` 108.1 KB gzip). |
| Unit / Integration Tests | `npm test` (`vitest run`) | **Passed** | 9 test files passed, 13 tests passed in 62.35s. |
| Production Build | `npm run build` (`vite build`) | **Passed** | Built 2271 modules in 24.26s (`dist/index.html` + CSS + 5 JS chunks). |
| Lighthouse Accessibility (`/login`) | `npx --yes lighthouse http://127.0.0.1:4173/login --only-categories=accessibility` | **96 / 100** | 1 serious failing audit: `color-contrast` on `footer.mx-auto` (`4.13:1` `#64748b` on `#090b10` at `11px`). |
| Playwright Baseline (`redesign-verify/`) | `redesign-verify/verify.py` (mocked API on 9 protected routes + public `/login`) | **Completed** | All 60 screenshots (`10` screens × `2` themes × `3` widths) + `27/27` state checks (`loading`, `empty`, `error`) + `0` console errors. Found document horizontal overflow on `overview` at `360px` & `390px` and column clipping on 5/6 tables at `1280px`. |

### 4. Frozen Frontend Contract
- **Routes (10):** `/login`, `/`, `/agents`, `/agents/:agentId`, `/tools`, `/policies`, `/approvals`, `/security-events`, `/audit-logs`, `/settings` (`*` → `/`).
- **API Endpoints:**
  - `GET /health`, `GET /ready`
  - `POST /api/v1/auth/login`, `GET /api/v1/auth/session`, `POST /api/v1/auth/logout`
  - `GET /api/v1/agents`, `GET /api/v1/agents/:agentId`, `POST /api/v1/agents`, `PATCH /api/v1/agents/:agentId/status`
  - `GET /api/v1/tools`, `GET /api/v1/tools/:toolName`, `POST /api/v1/tools`, `PATCH /api/v1/tools/:toolName`
  - `GET /api/v1/policies`, `GET /api/v1/policies/:policyId`, `POST /api/v1/policies`, `PATCH /api/v1/policies/:policyId`
  - `GET /api/v1/approvals`, `GET /api/v1/approvals/:approvalId`, `POST /api/v1/approvals/:approvalId/approve`, `POST /api/v1/approvals/:approvalId/reject`
  - `GET /api/v1/audit-events`, `GET /api/v1/audit-events/:eventId`
- **Auth Flow:** Server-issued `HttpOnly` `chaperone_session` cookie + in-memory `chaperone_csrf` / `X-CSRF-Token`, 30-min idle lock, global 401/`ADMIN_NOT_CONFIGURED` handler, RBAC (`super_admin`, `approver`, `viewer`).
- **Third-Party Integrations:** Google Fonts (`fonts.googleapis.com` / `fonts.gstatic.com`).

---

## Phase 1: Impeccable Installation (Completed)
- **Installed Command:** `npx impeccable install -y --providers=antigravity --scope=project --no-hooks`
- **Installed Artifacts:**
  - `.agent/skills/impeccable/` (`v4.12.1`, `SKILL.md`, `reference/*.md`, `scripts/impeccable.cmd`, `scripts/*`)
  - Engine binary `v0.1.33` cached at `C:\Users\ADMIN\.impeccable\bin\0.1.33\impeccable.exe` (SHA-256 verified)
  - `.impeccable/config.json` created with `{"telemetry": false}`
  - `.gitignore` updated to ignore `.impeccable/` (keeping `PRODUCT.md` and `DESIGN.md` tracked)
  - `PRODUCT.md` created at repo root (`impeccable:product-schema 1`)
- **Verification:** Ran `.\.agent\skills\impeccable\scripts\impeccable.cmd telemetry status` (`telemetry: off`) and `.\.agent\skills\impeccable\scripts\impeccable.cmd context`.
- **Available Commands (24):**
  - Plan & Setup: `init`, `document`, `shape`, `extract` *(+ deprecated `craft`)*
  - Review: `critique`, `audit`
  - Steer: `bolder`, `quieter`, `distill`, `colorize`, `typeset`, `layout`, `animate`, `delight`, `overdrive`
  - Finish: `polish`, `harden`, `clarify`, `adapt`, `optimize`, `onboard`
  - Iterate Live: `live`, `generate`
- **Phase Mapping:** Phase 2 (`critique`, `audit`, `concept-seed`, `shape`) → Phase 3 (`extract`, `typeset`, `colorize`, `layout`, `animate`, `critique`, `polish`, `adapt`, `harden`) → Phase 4 (`layout`, `harden`, `onboard`, `critique`, `polish`, `adapt`) → Phase 5 (`audit`, `optimize`, `detect`, `document`).

---

## Phase 2: Read-Only Audit & Design Direction (Approved at Checkpoint 2)

### 1. Synthesized Audit Findings (Dual-Agent Assessment A + Assessment B)
- **Method:** Dual-agent read-only review (`Assessment A`: design & code audit across all 10 routes/components/schemas; `Assessment B`: `impeccable detect` + Lighthouse + Playwright telemetry across 10 routes × 2 themes × 4 viewports against mocked API).
- **Scores:**
  - **Design Heuristics (`Assessment A`):** **22 / 40** (Acceptable — high cognitive load `5/8` failures; category-generic obsidian+sky SaaS look)
  - **Technical Audit (`Assessment A`):** **9 / 20** (Poor — Accessibility `2/4`, Performance `2/4`, Theming `2/4`, Responsive `1/4`, Implementation Integrity `2/4`)
  - **Detector & Telemetry (`Assessment B`):**
    - `impeccable detect http://127.0.0.1:4175/login`: **5 findings** at 1280×800 (2 warnings: `tiny-text` 11px, `low-contrast` `4.1:1` footer; 3 advisories: `straggler`, placeholder contrast `4.1:1`). Static source scan returned `[]` (regex-only blindspot on JSX).
    - **Document horizontal overflow:** `overview` overflows `+132px` at `360x800` and `+102px` at `390x844` (`scrollWidth=492` because grid children in `Overview.jsx` lack `min-w-0` around `truncate` text).
    - **Desktop `1280px` column clipping:** **5 of 6 data tables** (`Agents`, `Tools`, `Policies`, `Security Events`, `Audit Logs`) clip right-side `Actions`, `Execution`, `Verification`, and `Correlation` columns inside `.overflow-x-auto` at `1280x800`!
    - **Mobile popover clipping:** `Topbar` notification popover (`w-80`) clips `-62px` off the left viewport edge at `360px`.
    - **Keyboard & Dialog A11y Blockers (P0/P1):** `<tr onClick>` in `SecurityEvents` & `AuditLogs` is completely unreachable by keyboard; `Modal`, `Drawer`, `ConfirmDialog`, and mobile `Sidebar` lack focus traps, focus return, and unique title IDs; filter `<input>`/`<select>` elements use `focus:outline-none` with no focus ring; Topbar popovers ignore `Escape`; `Login` tabs lack `aria-controls`/arrow-key nav; no skip-to-main link; zero `prefers-reduced-motion` rules.
    - **Light-mode contrast failures (P1):** `bg-sky-600` (`4.10:1`), `bg-emerald-600` (`3.77:1`), `text-sky-600` (`4.10:1`), `text-slate-400` (`2.56:1`), `amber-600` badge (`2.68–2.84:1`), `rose-500` (`3.60:1`), and hardcoded dark Recharts ticks/legends (`#94a3b8` `2.56:1`, `#f59e0b` `2.15:1`) fail WCAG AA 4.5:1.
    - **State & RBAC gaps (P0/P1):** `canApprove`/`canManageConfig` in `AuthContext.jsx` are never checked in UI; `?highlight=` deep link on `Approvals` fails silently during loading/error; `AgentDetails` sub-queries, `Tools` drawer policies, and `Settings` health failures show empty/static states instead of errors; `AuditLogs` closing timeline leaves `correlationFilter` stuck; `Overview` makes 11–17 calls/30s and flips metric semantics >100 events; `Settings` renders internal dev backlog notes.
- **Under-Used Backend Data:**
  - **Already returned in existing API payloads:** `AuditEventResponse.chain_seq`, `previous_hash`, `record_hash`, `event_type` (omitted from `AuditLogs` table!), `approval_id`, `reviewed_at`, `policy_id`, `policy_version`, `reviewer_id`, `verification_outcome`; `AdminSessionResponse.expires_at`; `ApprovalResponse.reviewer_id`/`reviewed_at`/`reviewer_comment` on resolved tabs.
  - **Unused backend routes (outside frozen frontend contract — reported in gaps list, NOT added):** `GET /api/v1/audit-events/integrity`, `GET/POST/PATCH /api/v1/auth/users`, `GET /api/v1/audit-events?approval_id=`.

### 2. Proposed Design Direction (Seed Reference: `seed:a6322ebc8d900550`)
- **Concept ("Precision Governance Ledger"):** Transform AXLY Chaperone from a generic dark-blue cloud SaaS template into an authoritative, calm **Security Governance & Cryptographic Audit Ledger** inspired by Swiss typographic technical manuals and archival verification ledgers. Every surface prioritizes deterministic decision legibility (`ALLOW`, `DENY`, `REQUIRE_APPROVAL`, `VERIFIED`, `FAILED`), unclipped 1280px operational tables, visible precedence hierarchy, and cryptographic hash-chain provenance without decorative noise.
- **Typography:** **`Public Sans`** (UI & headings — crisp civic/operational neo-grotesque replacing `Inter`) + **`JetBrains Mono`** (strictly for IDs, correlation traces, hashes, resource scopes, and timestamps with `tabular-nums`). Fixed rem scale (`12px` minimum for badges/captions so zero `<12px` micro-text exists, `13px` dense table/control text, `14px` body, `18px`/`22px`/`26px` clear `h1 > h2 > h3` hierarchy).
- **Palette & Meaningful Status Colors (WCAG AA >= 4.5:1 in both themes):**
  - **Dark ("Graphite Vault"):** `#111214` canvas, `#17191C` elevated surface, `#1C1F24` secondary rail/toolbar layer, `rgba(255,255,255,0.10)` hairline borders, `#F2F4F7` primary ink, `#B4BCC8` secondary ink.
  - **Light ("Archival Vellum", default):** `#F6F5F1` warm paper canvas, `#FFFFFF` elevated surface, `#ECEAE3` secondary rail/toolbar layer, `rgba(20,22,26,0.12)` hairline borders, `#14161A` primary ink, `#4A5260` secondary ink.
  - **Primary Accent ("Signal Cobalt"):** `#15499E` (white ink, >8:1) in Light; `#63A4FF` (`#0C1320` ink on solid, `#78B3FF` text links) in Dark.
  - **Semantic Status:** Forest Green (`ALLOW`/`ACTIVE`/`VERIFIED`), Signal Ochre (`REQUIRE_APPROVAL`/`PENDING`/`MEDIUM`), Vermilion Red (`DENY`/`BLOCKED`/`REJECTED`/`FAILED`/`HIGH`), Deep Crimson (`CRITICAL` — replaces purple/fuchsia), Neutral Pewter (`DISABLED`/`EXPIRED`/`N/A`).
- **Spacing, Radii, Borders, Shadows:** Architectural `6px` cards/drawers, `4px` inputs/buttons/badges, `1px` crisp borders at rest (no resting drop shadows, no `border-l-4` side tabs), soft elevation shadows strictly on floating modals/drawers/popovers, `>= 24px`/`44px` mobile hit targets.
- **Motion Principles:** Crisp `150ms–200ms cubic-bezier(0.2, 0, 0, 1)` state transitions only; zero decorative entrance choreography; full `@media (prefers-reduced-motion: reduce)` CSS and chart support.
- **Theme Strategy:** Full Dual Theme (`light` default per Checkpoint 3 + `dark` toggle), semantic CSS custom properties (`--bg-canvas`, `--bg-surface`, `--bg-rail`, `--text-primary`, `--text-secondary`, `--accent`, `--border-subtle`, status tokens) synced before first paint via inline head script (eliminating theme flash) and shared directly by Recharts!
- **Navigation & Layout:** Collapsible `248px` left rail (`--bg-rail`) + sticky `56px` topbar (`--bg-surface`, no backdrop-blur) + skip-to-main link + `<h1>` placed inside `<main>` + focus-trapped accessible `Modal`/`Drawer`/mobile `Sidebar` + responsive popover bounds. **Pilot screen:** **`Overview`** (`/` — most data-heavy view + current 360px overflow).
- **Data Visualization:** Theme-tokenized Recharts wrappers with SVG contrast-safe axis ticks/legends, integer step/bar clarity (replacing smooth splines on sparse buckets), responsive mobile axis labels, and accessible tabular summaries.
- **Deliberately Avoided:** Obsidian-cyan AI-SaaS cliché, gradients/glows/glassmorphism, 10 equal-weight double-counted KPI boxes, `border-l-4` row bars, `Inter` font, fuchsia/purple critical badges, clipped desktop tables, `<12px` micro-text.

---

## Screen Checklist

| # | Screen | Route | Auth | Before Screenshots | Verification Mode | Redesign Status | Critique / Polish | Phase 5 Verified |
|---|---|---|---|---|---|---|---|---|
| 1 | Login | `/login` | Public | Done (dark & light @ 1280, 768, 360) | Live preview (`http://127.0.0.1:4173/login`) | Done | Done | Passed (Live preview) |
| 2 | Overview *(Pilot)* | `/` | Protected | Done (dark & light @ 1280, 768, 360) | Mocked API (`redesign-verify/`) | Done | Done | Passed (verified against mocked API) |
| 3 | Agents | `/agents` | Protected | Done (dark & light @ 1280, 768, 360) | Mocked API (`redesign-verify/`) | Done | Done | Passed (verified against mocked API) |
| 4 | Agent Details | `/agents/:agentId` | Protected | Done (dark & light @ 1280, 768, 360) | Mocked API (`redesign-verify/`) | Done | Done | Passed (verified against mocked API) |
| 5 | Tools | `/tools` | Protected | Done (dark & light @ 1280, 768, 360) | Mocked API (`redesign-verify/`) | Done | Done | Passed (verified against mocked API) |
| 6 | Policies | `/policies` | Protected | Done (dark & light @ 1280, 768, 360) | Mocked API (`redesign-verify/`) | Done | Done | Passed (verified against mocked API) |
| 7 | Approvals | `/approvals` | Protected | Done (dark & light @ 1280, 768, 360) | Mocked API (`redesign-verify/`) | Done | Done | Passed (verified against mocked API) |
| 8 | Security Events | `/security-events` | Protected | Done (dark & light @ 1280, 768, 360) | Mocked API (`redesign-verify/`) | Done | Done | Passed (verified against mocked API) |
| 9 | Audit Logs | `/audit-logs` | Protected | Done (dark & light @ 1280, 768, 360) | Mocked API (`redesign-verify/`) | Done | Done | Passed (verified against mocked API) |
| 10 | Settings | `/settings` | Protected | Done (dark & light @ 1280, 768, 360) | Mocked API (`redesign-verify/`) | Done | Done | Passed (verified against mocked API) |

## Phase 5 Verification Summary

All verification runs completed cleanly after the final code edit on `redesign/impeccable`:

- **Production build & unit/integration tests:** `npm --prefix frontend run build` succeeded (`2274` modules built cleanly); `npm --prefix frontend test -- --run` passed `9/9` test files (`13/13` tests).
- **Impeccable anti-pattern & craft audit:** `.\\.agent\\skills\\impeccable\\scripts\\impeccable.cmd detect --json frontend/src frontend/index.html` returned `[]` (0 violations).
- **Responsive captures & state coverage (`redesign-verify/verify.py --phase after --states --interactions`):** `60/60` captures (`10` screens × `2` themes × `3` viewports: `1280`, `768`, `360` px) with `0` horizontal overflow and `0` console error groups; all `27` state checks (`loading`, `empty`, `error` across all 9 protected screens) passed. Protected routes are verified against schema-faithful mocked fixtures in `redesign-verify/` (not a live backend database).
- **Deep accessibility, contrast, keyboard, RBAC & contract audit (`redesign-verify/audit_phase5.py`):**
  - Default theme on fresh load: Light (`Archival Vellum`, `colorScheme: "light"`, `rgb(246, 245, 241)`).
  - Reduced motion (`prefers-reduced-motion: reduce`): respected (`transitionDuration: 1e-05s`).
  - Keyboard & focus: Login ARIA `tablist` (`ArrowRight`/`ArrowLeft` switching + `:focus-visible` indicator) and 360px mobile navigation drawer (`Tab` loop trapped inside dialog, `Escape` closes and returns focus to menu toggle) passed.
  - Contrast & typography sweep (`20/20` views across all 10 routes in Light and Dark): `0` WCAG AA contrast failures and `0` sub-12px computed text nodes.
  - Interactive clicks & RBAC: all sidebar navigation links, `4/4` Overview Recharts panels, topbar notifications/theme/account controls, modals/confirm dialogs, drawers, filter presets, timeline inspection, Settings health probes/theme buttons/sign-out, and `viewer` role read-only guards passed with `0` unexpected console/HTTP errors (`GET /api/v1/auth/session` HTTP `401` on logged-out `/login` load is expected).
  - API contract freeze: `0` contract violations across all observed calls (`unique_api_calls` in `phase5-audit.json` and `after-report.json`).
- **Lighthouse accessibility (`npx --yes lighthouse http://127.0.0.1:4173/login --only-categories=accessibility`):** **100/100** (`0` failing audits, up from `96/100` baseline).
- **Copy preservation:** All existing copy, headings, labels, navigation text, and client validation rules remain verbatim (the only theme label update reflects the user's explicit *"make default light not dark"* override in Checkpoint 3). Separate copy cleanup suggestions and backend capability gaps are documented in the final delivery report.
