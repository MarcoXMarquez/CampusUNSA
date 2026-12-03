# Cloud Deployment Guide: Vercel + Render + Supabase + Upstash

This guide defines the recommended split-stack cloud deployment topology for CampusUNSA using free-tier managed services and a CI-gated `deploy` branch.

---

## 1. Architecture Overview

CampusUNSA splits its runtime across specialized platforms:

- **Vercel (Hobby Free Tier):** Hosts `frontend/` (Next.js 14 PWA).
- **Render (Free Web Service) or Railway:** Hosts `backend/` (FastAPI Docker service + Alembic migrations).
- **Supabase (Free Tier):** Hosts PostgreSQL 16 (via IPv4 Session Pooler on port `5432` with SSL).
- **Upstash (Free Tier):** Hosts Redis 7 over TLS (`rediss://`) for OTP state and `/api/v1/health`.

```mermaid
flowchart LR
    U[Student Browser / PWA] --> V[Vercel: Next.js 14 Frontend]
    V -->|HTTPS REST API| B[Render/Railway: FastAPI Docker Backend]
    B -->|Session Pooler TLS| S[(Supabase PostgreSQL 16)]
    B -->|rediss TLS| R[(Upstash Redis 7)]
```

### CI-Gated Promotion Flow

Production deployments follow a protected branch model so unverified commits never trigger Vercel or backend builds:

```mermaid
flowchart LR
    F[feature/* branch] -->|Pull Request| M[main]
    M -->|push triggers| CI[ci.yml: Backend, Frontend, 1000-User Load Gate]
    CI -->|conclusion == success| P[promote-deploy.yml]
    P -->|fast-forward push| D[deploy branch]
    D -->|auto deploy| V[Vercel + Backend Host]
```

---

## 2. Step-by-Step Infrastructure Setup

### Step 1: Provision PostgreSQL on Supabase (Free Tier)

1. Create a Supabase project in your target region (for example `us-east-1`, aligned with Render and Vercel US East).
2. Open **Connect -> Connection String** and choose **Session pooler** (port `5432`, IPv4 compatible).
3. Record the connection URI and append `?sslmode=require`:
   ```text
   postgresql://postgres.<PROJECT_REF>:<DB_PASSWORD>@aws-0-us-east-1.pooler.supabase.com:5432/postgres?sslmode=require
   ```
4. Note that `backend/alembic/env.py` configures `include_object` so Alembic manages only CampusUNSA metadata tables and never alters Supabase internal tables.

#### Provision private storage for Lost and Found

1. Create a private bucket named `lost-found` in Supabase Storage. Allow `image/jpeg` objects with a file size limit of at least 4 MiB.
2. Set the three `LOST_FOUND_STORAGE_*` variables in the backend service. Keep the `service_role` credential in the backend environment.
3. In staging, publish an item with a test student account and confirm that both the thumbnail and full photo load from the CampusUNSA API. Confirm that an unrelated account cannot see any claim proof or pickup instructions.

### Step 2: Provision Redis on Upstash (Free Tier)

1. Create a Regional Redis database in Upstash (`us-east-1`, Free plan).
2. Copy the TLS connection string (`REDIS_URL`), formatted as:
   ```text
   rediss://default:<UPSTASH_PASSWORD>@<HOST>.upstash.io:6379
   ```

### Step 3: Generate Distinct Production Secrets

Run locally to generate two separate 256-bit hex secrets (`Settings.validate_and_resolve_urls` enforces `ENCRYPTION_KEY != SECRET_KEY` in `production`):

```bash
openssl rand -hex 32   # SECRET_KEY
openssl rand -hex 32   # ENCRYPTION_KEY
```

### Step 4: Deploy Backend (`backend/`) on Render (Free Tier)

1. In Render, select **New -> Web Service** and connect `MarcoXMarquez/CampusUNSA`.
2. Configure:
   - **Branch:** `deploy`
   - **Root Directory:** `backend`
   - **Runtime:** `Docker`
   - **Docker Command (overrides dev `--reload`):**
     ```text
     /app/start.sh
     ```
3. Configure Environment Variables:

| Variable | Value |
| :--- | :--- |
| `ENVIRONMENT` | `production` |
| `DEBUG` | `False` |
| `SECRET_KEY` | Generated 64-char hex secret #1 |
| `ENCRYPTION_KEY` | Generated 64-char hex secret #2 (distinct) |
| `DATABASE_URL` | Supabase Session Pooler URI with `?sslmode=require` |
| `LOST_FOUND_STORAGE_URL` | Supabase HTTPS project URL, for example `https://<project-ref>.supabase.co` |
| `LOST_FOUND_STORAGE_BUCKET` | `lost-found` or the configured private bucket name |
| `LOST_FOUND_STORAGE_SERVICE_KEY` | Supabase legacy `service_role` key |
| `REDIS_URL` | Upstash `rediss://...` URI |
| `BACKEND_CORS_ORIGINS` | `["https://<your-app>.vercel.app"]` |
| `GOOGLE_CLIENT_ID` | Google Cloud OAuth Client ID |
| `GOOGLE_CLIENT_SECRET` | Google Cloud OAuth Client Secret |
| `GOOGLE_REDIRECT_URI` | `https://<your-backend>.onrender.com/api/v1/auth/google/callback` |
| `TASK_PARSER_PROVIDER` | `disabled` (or `gemini` with `GEMINI_API_KEY`) |

4. After deployment succeeds, verify `https://<your-backend>.onrender.com/api/v1/health` returns HTTP 200 with `"status": "healthy"`.

#### Enable WhatsApp and Telegram task reminders

- Apply the database migrations and keep the FastAPI service running continuously when reminders are enabled. The workers run in the backend process and cannot deliver on schedule while the host is asleep.
- For WhatsApp, configure `EVOLUTION_API_URL`, `EVOLUTION_INSTANCE_NAME`, `EVOLUTION_API_KEY`, `EVOLUTION_WEBHOOK_API_KEY` and `WHATSAPP_BOT_NUMBER` for deep links. Enable `WHATSAPP_TASK_WORKER_ENABLED` and configure Evolution to forward direct `MESSAGES_UPSERT` updates to `/api/v1/webhooks/whatsapp`, using the backend's webhook key.
- For Telegram, create a bot with BotFather. Configure `TELEGRAM_BOT_USERNAME`, `TELEGRAM_BOT_TOKEN` and a separate `TELEGRAM_WEBHOOK_SECRET`. Register the backend URL ending in `/api/v1/webhooks/telegram` with Telegram's `setWebhook` using that same `secret_token` and `message` updates. Keep credentials in the backend environment.
- Set `TASK_REMINDERS_ENABLED=true` to enable reminders for pending assignments with a deadline. Workers check the 24-hour and one-hour windows for linked student accounts. Each linked channel can receive one reminder per window for the current deadline. A task first seen in its final hour qualifies for the one-hour reminder.
- For a smoke test, pair an authorized student account with each bot, then send `Entregar informe mañana a las 18:00`. Verify the confirmation and that the task appears in **Tareas**. Send `/tareas` to verify the list. Use an isolated task due within an hour to verify a reminder and confirm that a completed task is suppressed.

#### Enable the official regulations index

- Make the PostgreSQL `vector` extension available to the migration user. The Docker development and CI profiles use PostgreSQL 16 with pgvector preinstalled.
- Provide a private Ollama address through `OLLAMA_BASE_URL`. Set `REGULATIONS_EMBEDDING_MODEL=embeddinggemma` and point `REGULATIONS_ANSWER_MODEL` to a multilingual model that supports Ollama structured outputs, such as `qwen2.5:3b`. Download both models on that host before enabling publication.
- Publish only verified, current official PDF documents from **Hugo > Reglamentos UNSA > Gestionar resoluciones**. Use a direct institutional PDF link when available. Publications start inactive. Review the PDF and amendments, retire superseded publications, then activate the reviewed document.
- Retrieval ranks by cosine distance. The evidence cutoff is 0.70 on the normalized angular similarity scale.
- Upload the same PDF with the same metadata after changing the embedding model to rebuild its vectors. Queries only search entries indexed with the currently configured model.
- The upload requires a text PDF with explicitly numbered articles. For scanned originals, use a reviewed text-searchable copy of the same official document.

### Step 5: Deploy Frontend (`frontend/`) on Vercel

1. In Vercel, import `MarcoXMarquez/CampusUNSA`.
2. Set **Root Directory** to `frontend` and Framework Preset to `Next.js`.
3. Add Environment Variables:

| Variable | Value |
| :--- | :--- |
| `NEXT_PUBLIC_API_URL` | `https://<your-backend>.onrender.com/api/v1` |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Same Google Cloud OAuth Client ID |

4. Deploy once to obtain your `.vercel.app` domain, then update `BACKEND_CORS_ORIGINS` in Render with that exact HTTPS origin (no trailing slash).
5. Under **Vercel Project Settings -> Git -> Production Branch**, set `deploy` instead of `main`.

### Step 6: Protect the `deploy` Branch on GitHub

1. Create or let `promote-deploy.yml` initialize the `deploy` branch once `ci.yml` passes on `main`.
2. In **GitHub -> Settings -> Branches / Rulesets**, restrict direct pushes to `deploy` by human developers while allowing GitHub Actions (`promote-deploy.yml`) to fast-forward verified commits.

### Step 7: Update Google Cloud OAuth Console

1. Add `https://<your-app>.vercel.app` under **Authorized JavaScript origins**.
2. Add `https://<your-backend>.onrender.com/api/v1/auth/google/callback` under **Authorized redirect URIs**.
