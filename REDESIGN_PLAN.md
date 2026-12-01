# REDESIGN_PLAN.md — AXLY Chaperone

> **Branch:** `redesign/impeccable` (branched from `main` @ `cea133c`)  
> **Scope:** Frontend only (`frontend/`). Backend, API contracts, auth logic, and `.env` files remain untouched.  
> **Size Mode:** 10 screens detected (> 4) → Keep all 3 checkpoints (Checkpoint 1, Checkpoint 2, Checkpoint 3).

---

## Phase 0: Identity, Safety, Baseline & Frozen Contract

### 1. Detected Project Brief
- **Name:** **AXLY Chaperone** (from `frontend/package.json` `"axly-chaperone-frontend"`, `README.md` `# AXLY Chaperone`, `frontend/index.html` `<title>`, and `BrandLogo.jsx`)
- **Category:** AI Agent Security & Governance Gateway — Administrative Control Plane
- **Audience:** Security administrators, SecOps leads, human approvers, and governance viewers overseeing autonomous AI agents and LLM tool invocations (`super_admin`, `approver`, `viewer` RBAC roles)
- **Tagline:** `"Safe autonomy. Human control."` (`README.md`, `Sidebar.jsx`, `Login.jsx`)
- **Existing Brand Assets to Keep:**
  - `BrandLogo.jsx` inline SVG shield-with-checkmark icon + `"AXLY Chaperone"` / `"Security Gateway"` lockup
  - Typography family declarations in `frontend/index.html` (`Inter` & `JetBrains Mono` from Google Fonts) — subject to Phase 2 typography direction review
  - Theme persistence key `axly_chaperone_theme` in `ThemeContext.jsx`
  - All existing verbatim copy, field names, and validation rules unless copy edits are approved separately
- **Frontend Stack:** React 18.3.1, Vite 6.4.6, Tailwind CSS 3.4.19 (`darkMode: 'class'`), React Router DOM 7.18.7, TanStack React Query 5.108.4, Axios 1.21.1, React Hook Form 7.92.0 + Zod 4.6.7 + `@hookform/resolvers`, Recharts 2.15.4, Lucide React 0.468.0, Vitest 2.1.9 + Testing Library + jsdom
- **Supported Themes:** Dark (default, `html.dark`, custom `obsidian` scale `#090B10`–`#212838`) and Light (`html` without `.dark`, `slate` palette)
- **Screens Behind Login:** **Yes.** 9 of 10 routes are wrapped in `ProtectedRoute` and redirect to `/login` without a valid `HttpOnly` admin session cookie. Only `/login` is publicly reachable unauthenticated.

### 2. Safety & Git Status
- Verified clean working tree on `main` (`cea133c`).
- Created and checked out `redesign/impeccable`.

### 3. Baseline Results (Captured 2026-12-01)
| Check | Command / Tool | Outcome | Notes |
|---|---|---|---|
| Dependencies | `npm --prefix frontend ls --depth=0` & `npm --prefix frontend ci --dry-run` | Passed | Existing `frontend/node_modules` intact (`axios@1.21.1`, `react@18.3.1`, `vite@6.4.6`, etc.); dry-run clean. |
| Unit / Integration Tests | `npm test` (`vitest run`) | **Passed** | 9 test files passed, 13 tests passed in 62.35s (Recharts `ResponsiveContainer` emits expected `width(0)/height(0)` warnings in jsdom). |
| Production Build | `npm run build` (`vite build`) | **Passed** | Built 2271 modules in 24.26s (`dist/index.html` 1.24 kB, CSS 33.86 kB, 5 JS chunks). |
| Local Run / Environment | `vite preview` + port probe | **Partial** | `vite preview` serves `dist/` cleanly on free port `4174`. Note: host ports `5173` & `8000` are occupied by a separate project (`AXLY Gateway`), and `backend/.env` does not exist — no AXLY Chaperone backend is currently running. |
| Lighthouse Accessibility | `where.exe lighthouse` / `require.resolve('lighthouse')` | **Unavailable** | Lighthouse is not installed locally. Playwright headless Edge checks ran instead (`0` horizontal overflow on `/login` at 1280/768/360px in dark & light modes). |

### 4. Frozen Frontend Contract

#### Routes (`frontend/src/app/router.jsx`)
1. `/login` — `Login` (Public)
2. `/` — `Overview` (Protected)
3. `/agents` — `Agents` (Protected)
4. `/agents/:agentId` — `AgentDetails` (Protected)
5. `/tools` — `Tools` (Protected)
6. `/policies` — `Policies` (Protected)
7. `/approvals` — `Approvals` (Protected)
8. `/security-events` — `SecurityEvents` (Protected)
9. `/audit-logs` — `AuditLogs` (Protected)
10. `/settings` — `Settings` (Protected)
- `*` — Redirects to `/`

#### API Calls (`frontend/src/services/*.js`)
| Service | Method | Path | Purpose |
|---|---|---|---|
| `health.js` | `GET` | `/health` | Gateway liveness & latency measurement |
| `health.js` | `GET` | `/ready` | Database readiness check |
| `auth.js` | `POST` | `/api/v1/auth/login` | Session login (`{ username, password }` or `{ admin_key }`) |
| `auth.js` | `GET` | `/api/v1/auth/session` | Validate current `HttpOnly` cookie session & refresh CSRF token |
| `auth.js` | `POST` | `/api/v1/auth/logout` | Server-side session revocation |
| `agents.js` | `GET` | `/api/v1/agents` | Paginated agent list (filters/pagination) |
| `agents.js` | `GET` | `/api/v1/agents/:agentId` | Single agent details |
| `agents.js` | `POST` | `/api/v1/agents` | Register agent (one-time API key reveal) |
| `agents.js` | `PATCH` | `/api/v1/agents/:agentId/status` | Activate/disable agent |
| `tools.js` | `GET` | `/api/v1/tools` | Paginated tool registry list |
| `tools.js` | `GET` | `/api/v1/tools/:toolName` | Single tool details |
| `tools.js` | `POST` | `/api/v1/tools` | Register tool |
| `tools.js` | `PATCH` | `/api/v1/tools/:toolName` | Update tool metadata / enabled status |
| `policies.js` | `GET` | `/api/v1/policies` | Paginated policy rules |
| `policies.js` | `GET` | `/api/v1/policies/:policyId` | Single policy rule |
| `policies.js` | `POST` | `/api/v1/policies` | Create policy rule |
| `policies.js` | `PATCH` | `/api/v1/policies/:policyId` | Update policy rule |
| `approvals.js` | `GET` | `/api/v1/approvals` | Paginated approval requests & pending badge polling |
| `approvals.js` | `GET` | `/api/v1/approvals/:approvalId` | Approval detail |
| `approvals.js` | `POST` | `/api/v1/approvals/:approvalId/approve` | Approve & optionally execute (`{ comment, execute_now }`) |
| `approvals.js` | `POST` | `/api/v1/approvals/:approvalId/reject` | Reject approval (`{ comment }`) |
| `audit.js` | `GET` | `/api/v1/audit-events` | Paginated audit/security events & correlation timeline (`order=asc`) |
| `audit.js` | `GET` | `/api/v1/audit-events/:eventId` | Single audit event detail |

#### Auth Flow (`AuthContext.jsx`, `api.js`, `auth.js`, `ProtectedRoute.jsx`)
- Credentials stay strictly in server-issued `HttpOnly` `chaperone_session` cookie (with `withCredentials: true`); never in `localStorage` or `sessionStorage`.
- CSRF synchronizer token (`chaperone_csrf` cookie / `csrf_token` JSON field) stored in memory only and injected as `X-CSRF-Token` on `POST`, `PUT`, `PATCH`, `DELETE`.
- Global interceptor catches `401` and `ADMIN_NOT_CONFIGURED`, clears in-memory state + React Query cache, and redirects to `/login` with notice.
- Client-side 30-minute inactivity auto-lock calls `POST /api/v1/auth/logout`.
- Client RBAC derivations: `canApprove` (`super_admin`, `approver`) and `canManageConfig` (`super_admin`).

#### Third-Party Integrations
- **Google Fonts** (`https://fonts.googleapis.com` / `https://fonts.gstatic.com` in `frontend/index.html` for `Inter` & `JetBrains Mono`).
- No third-party analytics, auth providers, or external JS SDKs.

#### Baseline "Before" Screenshots
Stored under `C:\Users\ADMIN\.gemini\antigravity\brain\f6bdf6d9-3e4b-4e2d-ac39-20ba5daa4ec1\screenshots\before\`:
- `/login`: `login-dark-1280.png`, `login-dark-768.png`, `login-dark-360.png`, `login-light-1280.png`, `login-light-768.png`, `login-light-360.png` (0 horizontal overflow on all 6 captures; isolated from host port 8000).
- Protected screens (9 routes): Blocked at `/login` pending Checkpoint 1 test credentials / local backend instructions (marked **pending access** below).

---

## Phase 1: Impeccable Installation Plan (Awaiting Checkpoint 1 Approval)

### 1. Compatibility Check (`pbakaus/impeccable` v4.12.1 / engine v0.1.33)
- Verified against official `README.md` and `docs/HARNESSES.md` in `pbakaus/impeccable`.
- **Google Antigravity is explicitly supported:**
  - Skills directory (project level): `.agent/skills/impeccable/` (`SKILL.md`, `reference/`, `scripts/`).
  - Hooks manifest (project level): `.agents/hooks.json` (`PostToolUse` & `Stop` hooks).
  - Note on Windows hooks: the official `.agents/hooks.json` uses POSIX shell guard syntax (`[ ! -f "../.agent/skills/impeccable/scripts/impeccable" ] || ...`). Also `.agent/skills/impeccable/scripts/impeccable.cmd` provides native Windows CMD/PowerShell invocation.

### 2. Exact Download, Write & Execution Inventory
- **Command to execute (project level only):**
  `npx impeccable install -y --providers=antigravity --scope=project` (or `--no-hooks` if hooks are declined).
- **Network calls:**
  1. `npx` fetches npm package `impeccable@4.12.1` (and optional `@impeccable/cli-windows-x64@0.1.33` if available) from `https://registry.npmjs.org` into npm's `_npx` cache.
  2. `impeccable install` downloads the skill bundle archive from `https://impeccable.style/api/download/bundle/universal` into `%TEMP%\impeccable-update-*.zip` (signature/checksum verified).
  3. Engine installer/launcher downloads `impeccable-windows-x64.exe` (`v0.1.33`) from `https://github.com/pbakaus/impeccable/releases/download/engine-v0.1.33/impeccable-windows-x64.exe` into `%USERPROFILE%\.impeccable\bin\0.1.33\impeccable.exe` (fail-closed SHA-256 verified against `engine-checksums.txt`: `c65f668ed800d3aca6dc9a443aa1c84c6d6d3d2e5fa86a73795ec8ec01304366`).
  4. During future design runs, `concept-seed` / `context` contacts `https://impeccable.style/api/roll`, `/api/chosen`, and `/api/version` unless telemetry is disabled (`"telemetry": false` in `.impeccable/config.json` or `DO_NOT_TRACK=1`).
- **Files written in project root:**
  - `.agent/skills/impeccable/SKILL.md`
  - `.agent/skills/impeccable/reference/*.md`
  - `.agent/skills/impeccable/scripts/*` (`impeccable`, `impeccable.cmd`, `VERSION`, `engine-checksums.txt`, `command-metadata.json`, `data/*`, `live-browser*.js`, `modern-screenshot.umd.js`)
  - `.agents/hooks.json` (unless `--no-hooks` is requested)
  - `.impeccable/` working files (`PRODUCT.md`, `DESIGN.md`, `.impeccable/config.json`, `.impeccable/config.local.json`) during Phase 2+ and `.gitignore` exclusions for ephemeral Impeccable artifacts.
- **Flagged remote script / binary execution:**
  - `npx impeccable` executes `cli/bin/cli.js` downloaded from npm, which in turn executes the precompiled native binary `impeccable-windows-x64.exe` fetched from GitHub Releases (SHA-256 verified).
  - If `--no-hooks` is omitted, `.agents/hooks.json` registers `PostToolUse` and `Stop` command hooks executing `../.agent/skills/impeccable/scripts/impeccable hook`.

### 3. Impeccable Commands & Planned Phase Mapping
All 24 commands documented in `pbakaus/impeccable` (`command-metadata.json`):
- **Plan & Setup:** `init`, `document`, `shape`, `extract` *(+ deprecated alias `craft`)*
- **Review:** `critique`, `audit`
- **Steer:** `bolder`, `quieter`, `distill`, `colorize`, `typeset`, `layout`, `animate`, `delight`, `overdrive`
- **Finish:** `polish`, `harden`, `clarify`, `adapt`, `optimize`, `onboard`
- **Iterate Live:** `live`, `generate`

**Planned Usage per Phase:**
- **Phase 1 verification:** `context` (via `.agent/skills/impeccable/scripts/impeccable.cmd context`) + `init` (to capture `PRODUCT.md`).
- **Phase 2 (Audit & Direction):** `audit` + `critique` (read-only assessment of current UI/UX/a11y) and `shape` / `new-work` (design direction & `DESIGN.md` replacement spec).
- **Phase 3 (Foundation & Pilot):** `extract` + `typeset` + `colorize` + `layout` + `animate` (tokens, shell, primitives, pilot screen) followed by `critique` + `polish` + `adapt` + `harden`.
- **Phase 4 (Remaining Screens):** `layout` + `harden` + `onboard` (empty/loading/error states) + `critique` + `polish` + `adapt` per screen (note: `clarify` copy proposals collected separately without altering verbatim copy unapproved).
- **Phase 5 (Verification):** `audit` + `optimize` + `detect` (static + rendered URL checks).

---

## Screen Checklist

| # | Screen | Route | Auth | Before Screenshots | Redesign Status | Critique / Polish | Phase 5 Verified |
|---|---|---|---|---|---|---|---|
| 1 | Login | `/login` | Public | Done (dark & light @ 1280, 768, 360) | Pending | Pending | Pending |
| 2 | Overview | `/` | Protected | Pending access | Pending | Pending | Pending |
| 3 | Agents | `/agents` | Protected | Pending access | Pending | Pending | Pending |
| 4 | Agent Details | `/agents/:agentId` | Protected | Pending access | Pending | Pending | Pending |
| 5 | Tools | `/tools` | Protected | Pending access | Pending | Pending | Pending |
| 6 | Policies | `/policies` | Protected | Pending access | Pending | Pending | Pending |
| 7 | Approvals | `/approvals` | Protected | Pending access | Pending | Pending | Pending |
| 8 | Security Events | `/security-events` | Protected | Pending access | Pending | Pending | Pending |
| 9 | Audit Logs | `/audit-logs` | Protected | Pending access | Pending | Pending | Pending |
| 10 | Settings | `/settings` | Protected | Pending access | Pending | Pending | Pending |
