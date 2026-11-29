# AssignFlow — Production Deployment, Database Recovery & Rollback Guide

## 1. Target Production Architecture

- **Reverse Proxy (Same-Origin Entry)**: Terminates HTTPS (TLS 1.2+), routes `/api/*` to FastAPI/Uvicorn, and serves `frontend-react/dist/` with SPA fallback (`try_files $uri $uri/ /index.html`).
- **Same-Origin Cookie Auth**: Serving React static assets and `/api/*` on the same origin ensures `HttpOnly`, `SameSite=Lax`, `Secure` session cookies work without cross-site cookie issues.
- **API Process**: FastAPI (`backend/app/main.py`) served by Uvicorn/Gunicorn behind the reverse proxy (`127.0.0.1:8000` or Unix socket).
- **Database**: Managed PostgreSQL instance with `assignflow` schema managed via Alembic (`alembic.ini`, `backend/alembic/`).
- **File Storage**: Persistent volume for `STORAGE_DIR` / `UPLOAD_DIR`, `SUBMISSIONS_UPLOAD_DIR`, `STAGING_UPLOAD_DIR`, and `RESOURCES_UPLOAD_DIR`.

---

## 2. Required Production Environment Variables

Configure via environment variables or a secured `.env` file (never commit `.env` to Git):

| Variable | Production Requirement |
| --- | --- |
| `ENVIRONMENT` | `production` |
| `DEBUG` | `false` (enforced by `Settings.validate_production_settings()`) |
| `SECRET_KEY` | High-entropy random secret (`openssl rand -hex 32`); default dev key is rejected |
| `DATABASE_URL` | PostgreSQL connection string (`postgresql+psycopg2://...`) |
| `ALLOWED_ORIGINS` | Explicit comma-separated HTTPS origin(s), e.g. `https://assignflow.example.edu` (`*` is rejected) |
| `CANONICAL_URL` | Canonical HTTPS base URL of the deployment |
| `STORAGE_DIR` | Persistent directory path for uploaded PDFs/submissions/resources |
| `MAX_UPLOAD_SIZE_MB` | `10` (must match reverse-proxy `client_max_body_size`, e.g. `12m`) |

**Frontend build (`frontend-react/`)**:
- Leave `VITE_API_BASE_URL` unset (empty `""`) for same-origin `/api/*` reverse-proxy deployments.
- Build with `cd frontend-react && npm ci && npm run build` to generate `frontend-react/dist/`.

---

## 3. Caching & Upload Limits

- `frontend-react/dist/index.html`: Serve with `Cache-Control: no-cache, no-store, must-revalidate` so clients always pick up new chunk hashes.
- `frontend-react/dist/assets/*`: Serve with `Cache-Control: public, max-age=31536000, immutable` (Vite content-hashed filenames).
- Reverse proxy upload limit: Set `client_max_body_size 12m;` (matching `MAX_UPLOAD_SIZE_MB=10` plus multipart overhead).

---

## 4. Database Migrations, Backup & Restore

- **Current Alembic Head**: `e2849b5d35d9` (`e2849b5d35d9_add_assignflow_v2_core_models.py`).
- **Pre-Migration Backup** (run by authorized operator before every schema migration):
  ```bash
  pg_dump --format=custom --schema=assignflow --file="assignflow_pre_deploy_$(date +%Y%m%d_%H%M%S).dump" "$DATABASE_URL"
  ```
- **Apply Migrations**:
  ```bash
  .venv/bin/alembic upgrade head
  ```
- **Restore Procedure** (to a clean/staging or recovered database):
  ```bash
  pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" assignflow_pre_deploy_<timestamp>.dump
  ```
- **Secret Rotation**: Update `SECRET_KEY` in production secret store and restart Uvicorn workers (invalidates existing JWT sessions; users re-authenticate cleanly).

---

## 5. Deployment & Rollback Checklist

### Pre-Deployment
1. Confirm `npm run build`, `npm run lint`, and `npm run test:run` pass in `frontend-react/`.
2. Confirm `ENVIRONMENT=production`, `DEBUG=false`, strong `SECRET_KEY`, and explicit `ALLOWED_ORIGINS` are set.
3. Verify `/api/health` returns `200 OK` (`status: "healthy"`, `database.connected: true`).

### Cutover Steps
1. Take and verify a fresh PostgreSQL backup (`pg_dump`).
2. Run `.venv/bin/alembic upgrade head`.
3. Build `frontend-react/dist/` and deploy static files to the reverse-proxy web root.
4. Start/reload Uvicorn workers (`uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --workers 4`).
5. Reload reverse proxy (see `docs/nginx.assignflow.conf.example`).

### Post-Deploy Smoke Tests
1. `curl -sf https://<domain>/api/health` → HTTP `200`.
2. Direct browser refresh on `/login`, `/dashboard`, `/semesters`, `/assignments` → HTTP `200` (SPA fallback).
3. Verify teacher login, student login, `HttpOnly; Secure; SameSite=Lax` cookie presence, PDF upload, and PDF/DOCX preview.

### Rollback Plan
1. If a React release regression occurs, redeploy the previous `frontend-react/dist/` artifact or check out the prior release tag and reload the reverse proxy (`nginx -t && systemctl reload nginx`).
2. If a database migration was applied and must be reverted, restore from the pre-deployment `pg_dump` backup taken in Step 1.

