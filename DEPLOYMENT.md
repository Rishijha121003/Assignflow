# AssignFlow v2.0.0 - Reference Deployment & Operations Guide

This guide documents the reference cloud deployment setup for **AssignFlow** — a **portfolio / placement demonstration project** — using Render Static Site + Render Web Service + Neon PostgreSQL + S3-compatible Object Storage.

> **Scope Note:** AssignFlow `v2.0.0` is a portfolio/demonstration project, not an officially adopted institutional production system. In-app notifications are implemented, while outbound email notifications (SMTP delivery) are deferred to a future version.

---

## 1. Architectural Overview

AssignFlow is a decoupled web application consisting of:
1. **Frontend Static Site (Render Static Site)**: Serves the compiled React 19 + TypeScript + Vite SPA (`frontend-react/dist/`, built with `VITE_API_BASE_URL` pointing to the API domain). Requires a Render Rewrite rule (`Source: /*`, `Destination: /index.html`, `Action: Rewrite`) for client-side SPA routing.
2. **Application Server (Render Web Service — FastAPI / Uvicorn)**: Serves the `/api/*` REST API, file downloads/previews, and `/api/health`.
3. **Database (Neon PostgreSQL 14+)**: Stores all relational entities in the dedicated schema `assignflow`.
4. **Storage (`STORAGE_BACKEND=s3` or `local`)**: Stores uploaded assignment PDFs, resources, and student submissions (`.pdf`, `.docx`, `.doc`, `.txt`, `.zip`). Production Render deployments use S3-compatible object storage (`STORAGE_BACKEND=s3`); persistent mounted disks use `STORAGE_BACKEND=local` with `STORAGE_DIR`.

---

## 2. Production Startup & Process Management

### Start Command
For standard Linux servers and container environments, use Uvicorn with multiple worker processes:

```bash
# Production start command (bind to all interfaces, multi-worker)
PYTHONPATH=backend .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2 --proxy-headers --forwarded-allow-ips=<TRUSTED_PROXY_IP_OR_CIDR>
```

- `--workers 2` (or `2 * CPU cores + 1`): Scales request processing across CPU cores.
- `--proxy-headers --forwarded-allow-ips=...`: Ensures client IP addresses, HTTPS schemes, and host headers are properly passed from your trusted reverse proxy only. Do not leave forwarded headers wide open on directly exposed servers.

### Database Pre-Deploy Migration Command
Before starting the web application process or routing live traffic, apply database migrations:

```bash
# Apply migrations to head revision (b7d9f3a12c4e)
.venv/bin/alembic -c alembic.ini upgrade head
```

---

## 3. Storage Configuration (S3 Object Storage & Persistent Disk)

In containerized or stateless hosting platforms (e.g. Render, Fly.io, ECS), the local filesystem is ephemeral and recreated on deploy or restart.

### Option A: S3-Compatible Object Storage (Recommended for Render)
Set `STORAGE_BACKEND=s3` along with the required S3 configuration variables (validated on startup when `ENVIRONMENT=production`):
```env
STORAGE_BACKEND=s3
S3_ENDPOINT_URL=https://<s3-compatible-endpoint>
S3_ACCESS_KEY_ID=<access-key>
S3_SECRET_ACCESS_KEY=<secret-key>
S3_REGION=<region>
S3_BUCKET=<bucket-name>
```

### Option B: Persistent Local Disk (`STORAGE_BACKEND=local`)
To store files on a persistent mounted volume instead of S3:
1. Provision a persistent disk or volume (minimum 10GB recommended).
2. Mount the volume to a path on the host or container (e.g., `/var/data/assignflow`).
3. Set the environment variables:
   ```env
   STORAGE_BACKEND=local
   STORAGE_DIR=/var/data/assignflow
   ```
4. The application will automatically create and organize:
   - `/var/data/assignflow/assignments/` (Teacher assignment PDFs)
   - `/var/data/assignflow/submissions/` (Student submission files)
   - `/var/data/assignflow/staging/` (Temporary upload staging leases)
   - `/var/data/assignflow/resources/` (Course resource files)

---

## 4. Custom Domain, DNS & TLS Setup

To connect a custom domain (e.g., `assignflow.yourinstitution.edu`):

### A. DNS Configuration
Configure DNS records with your registrar or DNS provider:

| Record Type | Name / Host | Target / Value | Purpose |
| :--- | :--- | :--- | :--- |
| **A** | `assignflow` (or `@` for apex) | `<Static Public IP of Host/Load Balancer>` | Directs IPv4 traffic to server |
| **AAAA** (Optional) | `assignflow` (or `@`) | `<IPv6 Address of Host>` | Directs IPv6 traffic |
| **CNAME** (Alternative) | `assignflow` | `<Hosting Provider Ingress Domain>` | Used when deploying to managed PaaS |

### B. HTTPS / TLS Termination
All production traffic MUST be encrypted with HTTPS to protect JWT session cookies, passwords, and student submissions.

Use a reverse proxy such as Nginx or Caddy to terminate TLS:

#### Example Caddyfile (Automatic TLS via Let's Encrypt)
```caddyfile
assignflow.yourinstitution.edu {
    reverse_proxy 127.0.0.1:8000
}
```

#### Example Nginx Configuration
```nginx
server {
    listen 80;
    server_name assignflow.yourinstitution.edu;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name assignflow.yourinstitution.edu;

    ssl_certificate /etc/letsencrypt/live/assignflow.yourinstitution.edu/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/assignflow.yourinstitution.edu/privkey.pem;

    client_max_body_size 15M;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

---

## 5. Production Health Checks & Monitoring

The health check endpoint is accessible without authentication:

```bash
curl -I https://assignflow.yourinstitution.edu/api/health
```

Expected Response:
```json
{
  "status": "healthy",
  "service": "AssignFlow",
  "environment": "production",
  "database": {
    "connected": true,
    "message": "Database connection healthy"
  }
}
```
If the database connection is lost or unreachable, the endpoint returns HTTP status `503 Service Unavailable` with `"status": "degraded"`.

---

## 6. Pre-Launch Checklist

- [ ] Production PostgreSQL database (Neon) provisioned with `assignflow` schema permissions and backed up before migrating.
- [ ] Database migrations applied (`alembic -c alembic.ini upgrade head` -> `b7d9f3a12c4e`).
- [ ] `SECRET_KEY` generated (`openssl rand -hex 32`) and set in production environment.
- [ ] Dedicated `MFA_ENCRYPTION_KEY` generated (`openssl rand -hex 32`) and set in production environment (required in `production`/`staging`).
- [ ] `FRONTEND_BASE_URL` (or `CANONICAL_URL`) set to the exact HTTPS production frontend domain (localhost URLs are rejected in `production`/`staging`).
- [ ] `ENVIRONMENT=production` and `DEBUG=False` configured.
- [ ] `ALLOWED_ORIGINS` configured with the exact production frontend domain(s).
- [ ] `COOKIE_SECURE=true` (auto-enforced when `ENVIRONMENT != development` and `DEBUG=False`).
- [ ] `STORAGE_BACKEND=s3` with all 5 `S3_*` variables configured (or persistent disk mounted with `STORAGE_DIR`).
- [ ] Render Static Site SPA rewrite rule configured (`Source: /*`, `Destination: /index.html`, `Action: Rewrite`).
- [ ] TLS certificate active and HTTP traffic redirected to HTTPS.
- [ ] Institutional/demo disclaimers in `frontend-react/src/features/legal/PrivacyPolicyPage.tsx` and `TermsConditionsPage.tsx` reviewed.
