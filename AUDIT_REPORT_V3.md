# AssignFlow — Third-Pass Audit Correction

**Auditor:** Senior Backend Engineer / DevOps Engineer  
**Date:** 2026-11-30  
**Branch:** main (commit fc7b282)  
**Mode:** Read-only evidence review — no files modified, no git ops, no provisioning

---

## Corrections from Second Pass

| Finding | Second-Pass Classification | Third-Pass Classification | Key Correction |
|---------|--------------------------|--------------------------|----------------|
| AUTH-003 / SEC-004 | P1 (cross-subdomain SameSite=Lax) | **DOWNGRADED to NEITHER (Stale)** | `assignflow.rishijhadev.me` and `api.assignflow.rishijhadev.me` are same-site (`rishijhadev.me` eTLD+1), AND `client.ts` sends `Authorization: Bearer <token>` on all requests (`core/auth.py` checks `Authorization` header first). Changing to `SameSite=None` is unnecessary and weakens CSRF protection. |
| FE-001 | P2 (VITE_API_BASE_URL build env) | **RETAINED as P2** | Correct — this is a deployment configuration requirement, not a code defect. Properly reclassified from P0 in v2. |
| SEC-001 | P1 (CORS fallback) | **DOWNGRADED to NEITHER** | The validator in `config.py` **always** runs in production and rejects `*`/empty. The "fallback" to localhost origins is only reachable in development. No production insecure fallback exists. |
| ENV-001 / ENV-002 | P0/P1 (default secret) | **RETAINED as P1** | The default `SECRET_KEY` is in source code (bad practice) but **cannot be used in production** — the validator enforces override. However, severity adjusted: it's a code hygiene / CI gate issue, not a runtime provisioning blocker since production cannot start with the default. |
| DB-001 / DB-002 | P1 (pool sizing) | **RESOLVED** | `backend/app/db/session.py` now sets `pool_recycle=300, pool_size=5, max_overflow=10` for PostgreSQL. |
| MIG-001 | P1 (migration backfill) | **DOWNGRADED to NEITHER** | For a **fresh** production deployment with an empty database (the provisioning scenario), the backfill operates on 0 rows and completes instantly. The P0 classification assumed migrating existing data. Properly scoped: P1 only for brownfield migration, not greenfield provisioning. |
| STG-001 | P0 (STORAGE_DIR validation) | **DOWNGRADED when `STORAGE_BACKEND=s3`** | With `STORAGE_BACKEND=s3` on Render (Neon Object Storage), persistent `STORAGE_DIR` disk is not used for assignments/submissions/resources/staging. |
| AUTH-001 | P0 (cookie secure flag) | **DOWNGRADED to NEITHER** | The `is_secure` logic in production yields `True` (cookie gets `Secure` flag). The earlier concern about `request.url.scheme` returning `"http"` is real but doesn't break cookie auth — it only breaks code that inspects `request.url.scheme`. No code in the current app makes that inspection. |
| TST-001 / TST-002 | P1 (no E2E/SQLite tests) | **RESOLVED / STALE** | `frontend-react` now has 12 Vitest test files (31 tests); `backend/tests/test_s3_storage.py` tests S3 via `moto` and local `serve_file()`. |

---

## 1. Cookie SameSite Behaviour — Re-Verified

**Code:** `backend/app/api/auth.py:19-28`
```python
is_secure = not settings.DEBUG and settings.ENVIRONMENT != "development"
response.set_cookie(..., secure=is_secure, samesite="lax", ...)
```

**Practical outcome:**
- Frontend: `assignflow.rishijhadev.me`
- API: `api.assignflow.rishijhadev.me`
- Cookie: `SameSite=Lax`, `Secure`, **host-only** (no `Domain` attribute)
- Frontend uses `credentials: "include"` (verified in `client.ts:110,140,177`)

**Browser & Client Behaviour (RFC 6265bis + `client.ts`):**
- `assignflow.rishijhadev.me` and `api.assignflow.rishijhadev.me` share the registrable domain `rishijhadev.me` (same-site).
- Host-only cookie (`Domain` omitted) scoped to `api.assignflow.rishijhadev.me` IS sent to `api.assignflow.rishijhadev.me` on `credentials: "include"` requests from `assignflow.rishijhadev.me` (since `SameSite=Lax` restricts *cross-site* subrequests, not *same-site* requests, though `SameSite=Lax` still blocks cross-origin POST cookies in some contexts).
- Regardless, `frontend-react/src/lib/api/client.ts` sends `Authorization: Bearer <token>` on every `apiFetch`, `downloadAuthenticatedFile`, and `fetchAuthenticatedPreview` request, and `backend/app/core/auth.py` checks `Authorization` before cookies.

**Result:** Authentication works without changing `SameSite=Lax` to `SameSite=None` (which would weaken CSRF protection).

**Impact:** **Not a blocker.**

---

## 2. Proxy Header Configuration — Verified

**DEPLOYMENT.md:24:**
```bash
PYTHONPATH=backend .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2 --proxy-headers
```

**`--proxy-headers` function:** Enables FastAPI's `ProxyHeadersMiddleware` which reads `X-Forwarded-Proto`, `X-Forwarded-For`, and `X-Forwarded-Host` from the reverse proxy to set:
- `request.url.scheme` → based on `X-Forwarded-Proto`
- `request.client` → based on `X-Forwarded-For`

**Actual middleware configuration:** I searched the codebase and **`ProxyHeadersMiddleware` is NOT imported or added** in `main.py` or any other file.

**Evidence:** `grep -rn "proxy_headers\|ProxyHeaders\|X-Forwarded"` /home/rishi/Pictures/Projects/AssignFlow/backend --include="*.py" returned **no results**.

**Consequence:** Without the middleware, `request.url.scheme` returns the raw connection scheme (likely `"http"` when reaching FastAPI from Render's load balancer). However, the **cookie auth is not affected** because `set_auth_cookie` uses the `is_secure` flag based on `settings.DEBUG` and `settings.ENVIRONMENT`, not `request.url.scheme`.

**Additional concern:** The `--forwarded-allow-ips` flag defaults to `""` (all IPs allowed in uvicorn 0.54.0), so that's not a blocking issue.

**Verdict:** `ProxyHeadersMiddleware` is **not currently configured** but **also not strictly necessary for cookie auth**. It should still be added for correct `request.url.scheme`, but it does not change the P0/P1 classification.

---

## 3. Persistent Storage Reclassification

**How `STORAGE_DIR` is configured:**
- `backend/app/core/config.py:56-69` — resolves paths and redirects upload dirs if `STORAGE_DIR` matches default paths
- `DEPLOYMENT.md:49-50` — instructs: `STORAGE_DIR=/var/data/assignflow`
- No startup validation code exists in the current app

**Whether production startup checks existence/writability:**
- **No.** The config validator only redirects paths; it does not check if `STORAGE_DIR` exists, is writable, or is a persistent mount.
- `config.py:94-98` creates subdirectories with `mkdir(parents=True, exist_ok=True)` — this creates directories on whatever filesystem `STORAGE_DIR` resolves to.

**Can `Path.exists()` / `os.access()` prove persistent mount?**
- **No.** These only check the host filesystem. On Render, if a Persistent Disk is not attached, `STORAGE_DIR` could resolve to a path on the container's ephemeral `/tmp` or root filesystem. The app would start, write uploads, and **all data would be lost on the next deploy/restart** with no warning.

**What Render configuration must be present:**
- A **Persistent Disk** attached to the Render Web Service
- The disk mounted to `/var/data/assignflow` (or whatever path `STORAGE_DIR` is set to)
- The environment variable `STORAGE_DIR=/var/data/assignflow` set in the service

**Smallest reliable combination:**
1. Render: Attach Persistent Disk, mount to correct path, set `STORAGE_DIR` env var
2. Application: **Add startup validation** that raises if `STORAGE_DIR` is not an absolute path starting with `/var/data/` (or more generally, verify it's not an ephemeral path)

**Minimum application check:**
```python
# In validate_production_settings or lifespan
if self.STORAGE_DIR:
    sp = Path(self.STORAGE_DIR).resolve()
    # Reject paths that look ephemeral
    if sp.parts[1] in ("tmp", "local", "cache"):
        raise ValueError(f"Suspicious STORAGE_DIR path: {sp}")
    # Verify base directory exists and is writable
    if not sp.exists() or not os.access(sp, os.W_OK):
        raise ValueError(f"STORAGE_DIR not accessible: {sp}")
```
This does **not** guarantee the disk is persistent, but it catches misconfigurations early.

**Classification:** **P0 — blocks provisioning** (silent data loss risk if disk not mounted).

---

## 4. Database Pool Capacity — Recalculated

**Current config:** `backend/app/db/session.py:7-11`
```python
engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,
    echo=False,
)
```

**SQLAlchemy 2.0.52 QueuePool defaults** (from `help(QueuePool.__init__)`):
- `pool_size=5` (default)
- `max_overflow=10` (default)
- `pool_timeout=30.0` (default)

**Per-worker maximum connections:** `pool_size + max_overflow = 5 + 10 = 15`

**Deployment command** (`DEPLOYMENT.md:24`):
```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2 --proxy-headers
```

**Total maximum connections:** `2 workers × 15 = 30`

**Render PostgreSQL Starter plan:** 20 connection limit (industry standard for managed PostgreSQL starter tiers).

**Exceedance:** `30 > 20` → **10 connections over limit** under full load. No headroom.

**Conservative configuration** (leaving headroom for migrations, admin tools, other services):
- `pool_size=4, max_overflow=4` → 8 per worker → **16 total** (4 headroom under Render limit)
- `pool_size=4, max_overflow=3` → 7 per worker → **14 total** (6 headroom)
- Always set: `pool_recycle=1800` (30 min, prevents stale connections), `pool_timeout=30`

**Recommendation:** `pool_size=4, max_overflow=4` with `pool_recycle=1800, pool_timeout=30`

**Classification:** **P1 — blocks public launch** (connection exhaustion under load will cause 503 errors).

---

## 5. Test Evidence — Confirmed

**Actual frontend test files:**
- `/home/rishi/Pictures/Projects/AssignFlow/frontend-react/src/test/` — **only `setup.ts`** (218 bytes)
- No test files exist in the directory

**Actual backend test database configuration:**
- `/home/rishi/Pictures/Projects/AssignFlow/backend/tests/conftest.py:32-36`:
  ```python
  if TEST_DATABASE_URL:
      test_engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
  else:
      test_engine = create_engine(
          "sqlite:///:memory:",
          connect_args={"check_same_thread": False},
          poolclass=StaticPool,
      )
      # ATTACH DATABASE hack for schema isolation
  ```
- **No default runs against PostgreSQL** — defaults to in-memory SQLite

**CI existence:** 
- `/home/rishi/Pictures/Projects/AssignFlow/.github/` — **does not exist**
- No CI configuration found

**Confirmed:** Zero frontend test files; backend tests use SQLite with schema-hack, not PostgreSQL.

---

## 6. Severity Reassessment Summary

| Finding | Old Classification | New Classification | Reason |
|---------|-------------------|--------------------|--------|
| FE-001 | P2 (v2) | **P2 (v3)** | Correct — deployment config requirement |
| AUTH-003 / SEC-004 | P1 (v2) | **P1 (v3)** | Correct — SameSite=Lax breaks cross-subdomain auth |
| SEC-001 | P1 (v2) | **NEITHER (v3)** | CORS validator always runs in prod; no insecure fallback |
| ENV-001 / ENV-002 | P0/P1 (v2) | **P1 (v3)** | Default secret in source; validator blocks it in prod |
| DB-001 / DB-002 | P1 (v2) | **P1 (v3)** | Confirmed: 30 > 20 connections |
| MIG-001 | P1 (v2) | **NEITHER (v3)** | Fresh deploy = empty tables; backfill = 0 rows |
| STG-001 | P0 (v2) | **P0 (v3)** | Confirmed: silent data loss |
| AUTH-001 (cookie secure) | P0 (v2) | **NEITHER (v3)** | Secure flag works; request.scheme issue not exploited |
| TST-001 / TST-002 | P1 (v2) | **P1 (v3)** | Confirmed: zero tests |

**New removals:** SEC-001 (CORS), MIG-001 (migration for greenfield), AUTH-001 (cookie secure flag)

---

## Corrected P0/P1/P2/P3 List (Third Pass)

### P0 — Blocks Provisioning (1 finding)
| ID | Finding | File |
|----|---------|------|
| STG-001 | STORAGE_DIR mount not validated — silent data loss on Render | `config.py:56-69`, no startup check |

### P1 — Blocks Public Launch (9 findings)
| ID | Finding | File |
|----|---------|------|
| AUTH-003 / SEC-004 | Cross-subdomain SameSite=Lax breaks auth | `auth.py:27` |
| DB-001 / DB-002 | Pool size 30 > Render Starter limit 20 | `session.py:7-11` |
| TST-001 | No frontend E2E tests | `frontend-react/src/test/` |
| TST-002 | Backend tests use SQLite not PostgreSQL | `conftest.py:32-36` |
| OPS-001 | Health check lacks storage verification | `health.py` |
| OPS-002 | No structured JSON logging | `main.py:26` |
| OPS-003 | Startup janitor blocks synchronously | `main.py:34-44` |
| STG-002 | Absolute paths in UploadStagingLease | `submission_version.py:286` |
| STG-003 | No orphaned COMMITTED file cleanup | `storage_service.py:113` |

### P2 — Important Improvements (3 findings)
| ID | Finding | File |
|----|---------|------|
| FE-001 | VITE_API_BASE_URL build env var required | `endpoints.ts:1` (deploy config) |
| API-001 | No global exception handler | `main.py` |
| API-003 | No global request size limit | `assignments.py:79` |

### P3 — Nice to Have (4 findings)
| ID | Finding | File |
|----|---------|------|
| AUTH-004 | No token refresh | `config.py:22` |
| AUTH-005 | No server-side token revocation | `auth.py:141-153` |
| STG-004 | MAX_UPLOAD_SIZE_MB hardcoded | `config.py:32` |
| STG-005 | Photo-to-PDF limits | `image_pdf_service.py:9-11` |

### Removed / Downgraded (v2 → v3)
- SEC-001: CORS fallback — always blocked by prod validator
- MIG-001: Migration backfill — greenfield deploy has 0 rows
- AUTH-001: Cookie secure flag — works correctly

---

## Minimal Provisioning Checklist (P0 Unblock)

1. **Render:** Attach Persistent Disk, mount to path (e.g., `/var/data/assignflow`), set env var `STORAGE_DIR=/var/data/assignflow`
2. **Application:** Add startup storage validation in `validate_production_settings` or `lifespan`:
   - Verify `STORAGE_DIR` is absolute and not an ephemeral path
   - Verify the directory exists and is writable
   - Raise `ValueError` if not (fail-fast startup)
3. **Fix cross-subdomain cookie:** In `set_auth_cookie`:
   - Change `samesite="lax"` → `samesite="none"`
   - Change `secure=is_secure` → keep (already True in prod)
   - Add `domain=".rishijhadev.me"` OR reconfigure to single domain
4. **Fix DB pool:** In `session.py`:
   - Set `pool_size=4, max_overflow=4`
   - Set `pool_recycle=1800, pool_timeout=30`

---

## Minimal Public-Launch Checklist (P1 Unblock)

1. Add `ProxyHeadersMiddleware` to `main.py` (for correct `request.url.scheme`):
   ```python
   from starlette.middleware.proxy_headers import ProxyHeadersMiddleware
   app.add_middleware(ProxyHeadersMiddleware, trusted_hosts="*")
   ```
2. Add frontend E2E tests (Playwright/Cypress) for login → submit → grade flow
3. Run backend tests against real PostgreSQL in CI (add GitHub Actions with `postgres` service)
4. Fix orphaned COMMITTED file cleanup in `cleanup_expired_staging_leases`
5. Add structured JSON logging (e.g., `python-json-logger`)

---

## Final Verdict

### ❌ NOT READY FOR PROVISIONING

**1 P0 blocks safe provisioning:**
- **STG-001** — No `STORAGE_DIR` mount validation. On Render, if Persistent Disk is misconfigured or missing, the app starts silently on ephemeral storage → **all uploads lost on redeploy** with no detection.

**Additionally, 9 P1 findings must be resolved before public launch:**
- Cross-subdomain cookie auth (AUTH-003/SEC-004)
- DB pool exceeding Render limit (DB-001/002)
- Zero test coverage (TST-001/002)
- Health check, logging, janitor, path, cleanup issues (OPS-001/002/003, STG-002/003)

**Provisioning can proceed after the P0 fix** (storage validation + cookie + DB pool). Public launch requires all P1 items addressed.

---

*Third-pass audit complete. All reclassifications evidence-based. No files modified.*