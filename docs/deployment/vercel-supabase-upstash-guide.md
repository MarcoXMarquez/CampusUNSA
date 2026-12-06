# Cloud Deployment Guide: Vercel (Frontend + Backend) + Supabase + Upstash

This guide defines the split-project serverless cloud deployment topology for CampusUNSA using free-tier managed services and a CI-gated `deploy` branch without Render.

---

## 1. Architecture Overview

CampusUNSA runs on three managed platforms:

- **Vercel Project 1 (`frontend/`, Hobby Free Tier):** Hosts the Next.js 14 PWA (`campus-unsa.vercel.app`).
- **Vercel Project 2 (`backend/`, Hobby Free Tier with Fluid Compute):** Hosts the FastAPI ASGI application (`backend/api/index.py`, `RUNTIME_MODE=serverless`) using `NullPool` and bounded inline webhook dispatch.
- **Supabase (Free Tier):** Hosts PostgreSQL 16 (Transaction Pooler on port `6543` for runtime, Session Pooler on port `5432` for Alembic migrations), private Storage (`lost-found`), and `pg_cron` + `pg_net` for scheduled reminder sweeps.
- **Upstash (Free Tier):** Hosts Redis 7 over TLS (`rediss://`) for OTP state, atomic webhook deduplication, retry queues, and distributed dispatch locks.

```mermaid
flowchart LR
    U[Student Browser / PWA] --> FE[Vercel Frontend: Next.js 14]
    FE -->|HTTPS REST API| BE[Vercel Backend: FastAPI Serverless]
    TG[Telegram / WhatsApp Webhooks] -->|HTTPS POST| BE
    BE -->|Transaction Pooler :6543 + NullPool| S[(Supabase PostgreSQL 16)]
    BE -->|rediss TLS| R[(Upstash Redis 7)]
    CRON[Supabase pg_cron + pg_net] -->|POST /api/v1/internal/jobs/dispatch| BE
```

### CI-Gated Promotion Flow

Production deployments follow a protected branch model so unverified commits never reach `deploy`:

```mermaid
flowchart LR
    F[feature/* branch] -->|Pull Request| M[main]
    M -->|push triggers| CI[ci.yml: Backend, Frontend, 1000-User Load Gate]
    CI -->|conclusion == success| MIG[promote-deploy.yml: alembic upgrade head via :5432]
    MIG -->|success| P[promote-deploy.yml: promote deploy branch]
    P -->|auto deploy| V[Vercel Frontend + Vercel Backend]
```

---

## 2. Step-by-Step Infrastructure Setup

### Step 1: Provision PostgreSQL and Storage on Supabase (Free Tier)

1. Create a Supabase project in your target region (for example `us-east-1`, aligned with Vercel US East).
2. Open **Connect -> Connection String** and record two URIs (both ending with `?sslmode=require`):
   - **Transaction pooler (port `6543`)** for Vercel `DATABASE_URL`:
     ```text
     postgresql://postgres.<PROJECT_REF>:<DB_PASSWORD>@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require
     ```
   - **Session pooler (port `5432`)** for GitHub Actions secret `DATABASE_MIGRATION_URL` (used by `alembic upgrade head`):
     ```text
     postgresql://postgres.<PROJECT_REF>:<DB_PASSWORD>@aws-0-us-east-1.pooler.supabase.com:5432/postgres?sslmode=require
     ```
3. `backend/alembic/env.py` configures `include_object` so Alembic manages only CampusUNSA metadata tables and never alters Supabase internal tables.

#### Provision private storage for Lost and Found

1. Create a private bucket named `lost-found` in Supabase Storage. Allow `image/jpeg` objects.
2. Set `LOST_FOUND_STORAGE_URL`, `LOST_FOUND_STORAGE_BUCKET`, and `LOST_FOUND_STORAGE_SERVICE_KEY` in the Vercel Backend project.
3. **Vercel Hobby 4.5 MiB Payload Limit:** In `RUNTIME_MODE=serverless`, FastAPI enforces a 3 MiB photo ceiling (~4.0 MiB JSON Base64) and a 4 MiB PDF ceiling so uploads never hit Vercel's 4.5 MiB body limit. Supporting larger files in a future phase requires direct-to-Supabase Signed Upload URLs.

### Step 2: Provision Redis on Upstash (Free Tier)

1. Create a Regional Redis database in Upstash (`us-east-1`, Free plan).
2. Copy the TLS connection string (`REDIS_URL`), formatted as:
   ```text
   rediss://default:<UPSTASH_PASSWORD>@<HOST>.upstash.io:6379
   ```

### Step 3: Generate Distinct Production Secrets

Generate three separate 256-bit hex secrets locally:

```bash
openssl rand -hex 32   # SECRET_KEY
openssl rand -hex 32   # ENCRYPTION_KEY
openssl rand -hex 32   # INTERNAL_CRON_SECRET
```

### Step 4: Deploy Backend (`backend/`) on Vercel (Hobby + Fluid Compute)

1. In Vercel, create a new project importing `MarcoXMarquez/CampusUNSA`.
2. Configure:
   - **Root Directory:** `backend`
   - **Production Branch:** `deploy`
   - **Fluid Compute:** Enabled (configured in `backend/vercel.json`)
3. Configure Environment Variables:

| Variable | Value |
| :--- | :--- |
| `ENVIRONMENT` | `production` |
| `RUNTIME_MODE` | `serverless` |
| `DEBUG` | `False` |
| `MAX_INFLIGHT_REQUESTS` | `6` |
| `SECRET_KEY` | Generated 64-char hex secret #1 |
| `ENCRYPTION_KEY` | Generated 64-char hex secret #2 (distinct) |
| `INTERNAL_CRON_SECRET` | Generated 64-char hex secret #3 (distinct) |
| `DATABASE_URL` | Supabase **Transaction Pooler (`:6543`)** URI with `?sslmode=require` |
| `REDIS_URL` | Upstash `rediss://...` URI |
| `LOST_FOUND_STORAGE_URL` | Supabase HTTPS project URL (`https://<project-ref>.supabase.co`) |
| `LOST_FOUND_STORAGE_BUCKET` | `lost-found` |
| `LOST_FOUND_STORAGE_SERVICE_KEY` | Supabase `service_role` key |
| `BACKEND_CORS_ORIGINS` | `["https://<your-frontend>.vercel.app"]` |
| `GOOGLE_CLIENT_ID` | Google Cloud OAuth Client ID |
| `GOOGLE_CLIENT_SECRET` | Google Cloud OAuth Client Secret |
| `GOOGLE_REDIRECT_URI` | `https://<your-backend>.vercel.app/api/v1/auth/google/callback` |
| `TASK_PARSER_PROVIDER` | `gemini` (or `disabled` for pure deterministic fallback) |
| `TASK_PARSER_MODEL` | `gemini-3.5-flash-lite` |
| `REGULATIONS_PROVIDER` | `gemini` (or `rules_only` when running without external LLM quota) |
| `REGULATIONS_GEMINI_MODEL` | `gemini-3.5-flash-lite` |
| `GEMINI_API_KEY` | Google AI Studio API key (Backend Vercel secret only; never expose to frontend) |

4. Configure `DATABASE_MIGRATION_URL` in **GitHub Repository Secrets** (Supabase Session Pooler `:5432`) so `promote-deploy.yml` runs `alembic upgrade head` automatically before promoting `deploy`.
5. After deployment succeeds, verify `https://<your-backend>.vercel.app/api/v1/health` returns HTTP 200 with `"status": "healthy"`.

#### Enable Scheduled Reminders and Queue Retries via Supabase `pg_cron`

1. In Supabase SQL Editor, store `campusunsa_api_url` and `campusunsa_cron_secret` in Supabase Vault.
2. Execute `docs/deployment/supabase-pg-cron-setup.sql` to schedule `POST /api/v1/internal/jobs/dispatch` every 2 minutes (`timeout_milliseconds := 25000`).
3. `backend/vercel.json` includes a daily cron (`0 8 * * *` -> `/api/v1/health`) so external API traffic keeps Supabase Free active past its 7-day inactivity window.

#### Enable Messaging Channels (Telegram and WhatsApp)

- **Telegram:** Set `TELEGRAM_BOT_USERNAME`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, and `TASK_REMINDERS_ENABLED=true` in Vercel Backend, then register `https://<your-backend>.vercel.app/api/v1/webhooks/telegram` via Telegram `setWebhook` (`allowed_updates: ["message"]`).
- **WhatsApp:** Use `WHATSAPP_PROVIDER=cloud` for pure serverless operation, or point `EVOLUTION_API_URL` to an externally hosted HTTPS Evolution API instance.

#### Enable Native PWA Web Push Notifications (iOS 16.4+ Home Screen PWA and Android)

Native Web Push runs independently of Telegram/WhatsApp bots and reuses the existing 2-minute `campusunsa-job-dispatch` `pg_cron` job (`POST /api/v1/internal/jobs/dispatch`) to send 24h, 1h, and 15m deadline alerts directly to subscribed devices via RFC 8291 (`aes128gcm`) and RFC 8292 (VAPID ES256).

1. Generate a P-256 VAPID key pair locally (never commit or paste `VAPID_PRIVATE_KEY` into git or chat):
   ```bash
   python3 -c "from app.services.messaging.web_push import generate_vapid_keypair; pub, priv = generate_vapid_keypair(); print('VAPID_PUBLIC_KEY=' + pub); print('VAPID_PRIVATE_KEY=' + priv)"
   ```
2. Add the following Production Environment Variables in Vercel Backend (`backend/`):
   - `VAPID_PUBLIC_KEY`: base64url-encoded 65-byte uncompressed P-256 public key
   - `VAPID_PRIVATE_KEY`: base64url-encoded 32-byte P-256 private scalar
   - `VAPID_SUBJECT`: `mailto:soporte@campusunsa.edu.pe` (or another valid `mailto:` / `https:` contact URI)
3. Redeploy Vercel Backend. On iOS, students must install CampusUNSA via **Share -> Add to Home Screen** and open the installed icon before activating notifications in **Ajustes**.

### Step 5: Deploy Frontend (`frontend/`) on Vercel

1. In Vercel, import `MarcoXMarquez/CampusUNSA` with **Root Directory** `frontend` and **Production Branch** `deploy`.
2. Set Environment Variables:

| Variable | Value |
| :--- | :--- |
| `NEXT_PUBLIC_API_URL` | `https://<your-backend>.vercel.app/api/v1` |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Same Google Cloud OAuth Client ID |

3. Update `BACKEND_CORS_ORIGINS` in Vercel Backend if the frontend domain changes.

### Step 6: Update Google Cloud OAuth Console

1. Add `https://<your-frontend>.vercel.app` under **Authorized JavaScript origins**.
2. Add `https://<your-backend>.vercel.app/api/v1/auth/google/callback` under **Authorized redirect URIs**.

---

## 3. Zero-Downtime Cutover and Rollback

1. Deploy and smoke-test the Vercel Backend project while the previous host remains live (`/api/v1/health` and authenticated `POST /api/v1/internal/jobs/dispatch`).
2. Switch `NEXT_PUBLIC_API_URL` on Vercel Frontend and redeploy Frontend.
3. Re-register messaging webhooks (`setWebhook`) and instruct any students using private iCal calendar links to copy the updated subscription URL.
4. To roll back immediately, revert `NEXT_PUBLIC_API_URL` on Vercel Frontend to the previous backend URL and redeploy Frontend.
