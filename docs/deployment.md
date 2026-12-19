# Deployment & Hardening Guide

Chaperone targets stateless FastAPI backend containers + PostgreSQL 16 + Nginx-served React frontend SPA.

## Production Security Checklist

1. **Secrets & Environment Configuration (`backend/.env.production.example`):**
   - Set strong `CHAPERONE_DATABASE_URL` (PostgreSQL with TLS in production) and `CHAPERONE_API_KEY_PEPPER` **before** issuing agent keys or creating administrator accounts (`create-admin-user`); keep `CHAPERONE_API_KEY_HASH_ITERATIONS=200000` and keep the pepper stable once accounts exist.
   - If using a Neon PostgreSQL connection string (`postgresql://...?sslmode=require&channel_binding=require`), convert the driver prefix and TLS query parameter to `postgresql+asyncpg://USER:PASSWORD@HOST/DB?ssl=require` for SQLAlchemy `asyncpg`.
   - For a deployed HTTPS public demo, set `CHAPERONE_ENV=production`, enforce HTTPS + `CHAPERONE_COOKIE_SECURE=true`, restrict `CHAPERONE_CORS_ORIGINS` strictly to your deployed frontend origin (for example `["https://your-demo.example"]`), ensure `CHAPERONE_CORS_ALLOW_METHODS` includes `"DELETE"` (`["GET","POST","PATCH","DELETE"]`), and keep `CHAPERONE_RATE_LIMIT_ENABLED=true`.
   - When deploying frontend (e.g., Vercel rewrite in `frontend/vercel.json`) separately from the backend (e.g., Render), ensure the backend service runs `alembic upgrade head` (including migration `0007_rbac_and_security_evaluation`) before starting Uvicorn and rolls out on push to `main` so new routes such as `GET /api/v1/auth/sessions` and `DELETE /api/v1/auth/users/{user_id}` are active immediately alongside frontend updates.
   - Production does not require `CHAPERONE_ADMIN_API_KEY`. Both `CHAPERONE_ALLOW_ADMIN_API_KEY_HEADER` and `CHAPERONE_ALLOW_BOOTSTRAP_KEY_LOGIN` default to `false` and the settings validator rejects enabling either in staging/production.
   - Provision named `super_admin` and `approver` users through the CLI/database bootstrap process; authenticate with server-managed sessions only.
2. **Individual RBAC Accounts & Session Cookies:**
   - Provision named administrators via `python -m app.cli create-admin-user --username <user> --role super_admin` (minimum 12-char password) or `POST /api/v1/auth/users`.
   - Enforce HTTPS termination in Nginx/Ingress so `chaperone_session` (`HttpOnly`, `SameSite=lax|strict`, `Secure=true`) and `chaperone_csrf` (`X-CSRF-Token`) remain protected in transit.
3. **Database Migrations, Audit Immutability & Backups:**
   - Run `alembic upgrade head` (including `0005_audit_append_only`) before booting traffic.
   - PostgreSQL triggers reject `UPDATE`, `DELETE`, and `TRUNCATE` on `audit_events`; ORM listeners provide an additional application-layer guard.
   - Use a dedicated runtime role that does not own `audit_events`. Grant it only `SELECT, INSERT` on `audit_events` and revoke `UPDATE, DELETE, TRUNCATE`; keep table ownership and migration privileges with a separate role.
   - These triggers do not protect against a database superuser/table owner who can alter or remove them. Export chain heads/event hashes to an external WORM store or SIEM and maintain encrypted backups.
4. **Rate Limiting & Worker Topology:**
   - Because Chaperone's built-in rate limiter runs in-memory per Python worker (`CHAPERONE_RATE_LIMIT_REQUESTS=120`), run **1 worker per replica** (`uvicorn app.main:app --workers 1`) and place Nginx `limit_req` / WAF / Redis rate limiting in front for horizontal scaling.
5. **Filesystem Sandbox Isolation:**
   - Mount `CHAPERONE_SANDBOX_DIR` on a dedicated non-privileged volume owned solely by the service account with `noexec,nosuid,nodev` mount flags on Linux.

## Local Docker Compose Preview

From PowerShell (provide `POSTGRES_PASSWORD` and `CHAPERONE_ADMIN_API_KEY` either in your PowerShell session or in `deploy/.env`):

```powershell
cd deploy
$env:POSTGRES_PASSWORD = "replace-with-a-strong-local-password"
$env:CHAPERONE_ADMIN_API_KEY = "replace-with-a-random-secret-at-least-32-characters"
docker compose up --build
```

- Create your first named administrator after containers start:

```powershell
docker compose exec backend python -m app.cli create-admin-user --username secadmin --role super_admin
```

- Web console + reverse proxy (`deploy/nginx.conf`): `http://localhost:8080`
- Notice `deploy/docker-compose.yml` defaults `CHAPERONE_COOKIE_SECURE=false` strictly for local non-TLS `http://localhost:8080` testing; set `CHAPERONE_COOKIE_SECURE=true` behind HTTPS.

## Continuous Integration (`.github/workflows/ci.yml`)

GitHub Actions executes on every push/PR:
- **Backend job (`postgres:16-alpine` service):** Ruff format/lint, Alembic upgrade/downgrade/upgrade, full Pytest suite, and the 68-scenario PostgreSQL benchmark with production PBKDF2/rate-limit settings.
- **Windows filesystem job (`windows-latest`):** handle-relative read/write/list tests plus deterministic parent-directory replacement tests for Windows filesystem operations.
- **Frontend job:** `npm ci`, `npm test`, `npm audit --omit=dev --audit-level=high`, `npm run build`.
- **Hygiene & Secrets job:** Ensures zero tracked live `.env` files and scans commit diffs with Gitleaks.
- **Benchmark artifact:** the backend job uploads timestamped JSON/Markdown reports and the latest report as a downloadable Actions artifact.


## Phase 1 RBAC & Security Evaluation Migration (`0007_rbac_and_security_evaluation`)

### Upgrade Procedure

```bash
cd backend
alembic upgrade head
```

Migration `0007_rbac_and_security_evaluation`:
- Expands `admin_users.role` constraint (`ck_admin_users_valid_admin_user_role`) to allow `'normal_admin'` alongside `'super_admin'`, `'approver'`, and `'viewer'`.
- Preserves all existing administrator accounts (`ravi-admin`, disabled `hackathon-demo`, etc.) and leaves `CHAPERONE_API_KEY_PEPPER` untouched.
- Creates singleton `security_settings` and evaluation persistence tables (`evaluation_runs`, `evaluation_scenarios`, `evaluation_results`, `evaluation_metrics`, `evaluation_reports`) with foreign keys and query indexes.

### Rollback Considerations

Before running `alembic downgrade 0006_agent_archive`:
1. Confirm no background security evaluation runs are active.
2. Revoke active sessions for any `normal_admin` accounts (downgrade maps `admin_users.role = 'normal_admin'` rows back to `'approver'` before restoring the 3-role constraint, and drops `security_settings` and all `evaluation_*` tables).

### Offline CLI Evaluation Check (CI / Local Verification)

```bash
cd backend
python -m app.evaluation.cli --seed 42 --scenarios-per-category 3 --min-attack-block-rate 0.90
```
