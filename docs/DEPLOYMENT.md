# AshvaLeela — Public Demo Deployment Guide

This guide covers deploying **AshvaLeela** as a reliable public demo using:

- **Frontend:** Vercel (React + Vite SPA)
- **Backend:** Render (FastAPI + Uvicorn ASGI)
- **Database:** Neon (Managed PostgreSQL 16)
- **Image Storage:** Cloudinary (Persistent event poster CDN)

---

## Architecture & Storage Behaviour

### Local Development vs. Production Image Storage

`POST /api/admin/uploads/event-image` (`backend/app/services/upload_service.py`) validates file extension (`.jpg`, `.jpeg`, `.png`, `.webp`), MIME type, magic bytes, and size (`<= 5 MB`) before choosing storage:

| Environment Configuration | Storage Behaviour | Returned `image_url` |
| :--- | :--- | :--- |
| **Cloudinary unset** (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` all empty) | **Local filesystem fallback:** writes into `backend/uploads/events/` served via FastAPI `/uploads` static mount | `/uploads/events/<uuid>.<ext>` |
| **Cloudinary fully configured** (all 3 credentials set) | **Production cloud storage:** signed server-side upload to Cloudinary (`https://api.cloudinary.com/v1_1/<cloud>/image/upload`) | `https://res.cloudinary.com/...` |
| **Partial Cloudinary credentials** (only 1 or 2 set) | **Fails closed** with HTTP `500` (`CLOUDINARY_CONFIG_ERROR`) to avoid silently writing posters to ephemeral disk | Error JSON |

> **Why Cloudinary on Render:** Render Free Web Services use an ephemeral filesystem that resets on redeploys and sleep/wake cycles. Returning a Cloudinary `https://` URL directly from `POST /api/admin/uploads/event-image` preserves uploaded posters persistently with zero database schema changes and zero frontend changes (`CLOUDINARY_API_SECRET` stays strictly on the backend).

---

## 1. Neon PostgreSQL Setup

1. Create a PostgreSQL 16 project in **Neon** (pick the AWS region closest to your Render service).
2. Copy the **Direct** (non-`-pooler`) connection string from the Neon Console.
3. Replace the protocol prefix `postgresql://` with `postgresql+psycopg://` (required for SQLAlchemy 2.0 + `psycopg` v3) and keep `?sslmode=require`:
   ```text
   postgresql+psycopg://<NEON_USER>:<NEON_PASSWORD>@<NEON_DIRECT_HOST>/<NEON_DB>?sslmode=require
   ```
4. **Direct vs. Pooled Connections:**
   - **Alembic migrations** (`backend/alembic/env.py`) read `ALEMBIC_DATABASE_URL` when set and must always use Neon's **Direct** URL.
   - **Application runtime (`DATABASE_URL`)** on a single Render instance should also use the **Direct** URL (`pool_pre_ping=True` in `backend/app/core/database.py` automatically recovers from Neon's 5-minute idle auto-suspend). Avoid PgBouncer `-pooler` endpoints unless prepared statements are explicitly disabled in `psycopg`.

---

## 2. Cloudinary Setup

1. Create a free Cloudinary account.
2. From the **Cloudinary Console -> Programmable Media / API Keys**, copy:
   - `Cloud Name` (`CLOUDINARY_CLOUD_NAME`)
   - `API Key` (`CLOUDINARY_API_KEY`)
   - `API Secret` (`CLOUDINARY_API_SECRET`) — **server-side only; never expose in `VITE_*` variables**.
3. Optional: override `CLOUDINARY_UPLOAD_FOLDER` (defaults to `ashvaleela/events`).

---

## 3. Render Backend Configuration (`backend/`)

Create a **Web Service** connected to your GitHub repository (`deployment` branch or deployed branch):

| Setting | Value |
| :--- | :--- |
| **Root Directory** | `backend` |
| **Environment / Runtime** | `Python 3` |
| **Build Command** | `pip install -r requirements.txt` |
| **Start Command** | `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| **Health Check Path** | `/api/health` |

### Render Environment Variables

| Variable | Example / Placeholder | Required | Notes |
| :--- | :--- | :---: | :--- |
| `PYTHON_VERSION` | `3.12.10` | Yes | Matches `requires-python = ">=3.12"` |
| `APP_NAME` | `AshvaLeela API` | No | FastAPI OpenAPI title |
| `ENVIRONMENT` | `production` | Yes | Runtime environment name |
| `DEBUG` | `false` | Yes | Keeps debug tracebacks disabled |
| `CORS_ORIGINS` | `["https://<your-frontend>.vercel.app"]` | Yes | **Must be a valid JSON array** matching exact Vercel origin(s) |
| `DATABASE_URL` | `postgresql+psycopg://<USER>:<PASS>@<DIRECT_HOST>/<DB>?sslmode=require` | Yes | Neon Direct URL |
| `ALEMBIC_DATABASE_URL` | `postgresql+psycopg://<USER>:<PASS>@<DIRECT_HOST>/<DB>?sslmode=require` | Recommended | Explicit Direct URL for Alembic |
| `JWT_SECRET_KEY` | `<64_CHAR_HEX_SECRET>` | Yes | Generate via `python -c "import secrets; print(secrets.token_hex(32))"` |
| `JWT_ALGORITHM` | `HS256` | No | Default `HS256` |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | No | Access token TTL in minutes |
| `CLOUDINARY_CLOUD_NAME` | `<YOUR_CLOUD_NAME>` | Prod uploads | Enables persistent poster CDN |
| `CLOUDINARY_API_KEY` | `<YOUR_API_KEY>` | Prod uploads | Paired with `CLOUDINARY_API_SECRET` |
| `CLOUDINARY_API_SECRET` | `<YOUR_API_SECRET>` | Prod uploads | Keep secret server-side only |
| `CLOUDINARY_UPLOAD_FOLDER` | `ashvaleela/events` | No | Cloudinary destination folder |

---

## 4. Database Migrations & Admin Provisioning

Render's Free tier does not provide an interactive SSH shell. Run initial migrations (if not waiting for start command) and provision the first `ADMIN` user once from your local `backend/` environment pointing temporarily at Neon:

```powershell
Set-Location backend
.\.venv\Scripts\Activate.ps1

$env:DATABASE_URL = "postgresql+psycopg://<NEON_USER>:<NEON_PASSWORD>@<NEON_DIRECT_HOST>/<NEON_DB>?sslmode=require"
$env:ALEMBIC_DATABASE_URL = $env:DATABASE_URL

alembic upgrade head
python -m app.cli create-admin --email <DEMO_ADMIN_EMAIL> --full-name "AshvaLeela Admin"
```

Use a strong password for the public demo admin account (never reuse local test credentials like `AdminPass123`). Public `/api/auth/register` always assigns `CUSTOMER` and cannot escalate privileges.

---

## 5. Vercel Frontend Configuration (`frontend/`)

`frontend/vercel.json` is included so React Router `BrowserRouter` paths (`/login`, `/categories`, `/events/:id`, `/bookings`, `/profile`, `/admin`) rewrite to `/index.html` instead of returning 404 on page refresh. Vite's local dev server (`npm run dev`) ignores `vercel.json`.

| Setting | Value |
| :--- | :--- |
| **Root Directory** | `frontend` |
| **Framework Preset** | `Vite` |
| **Build Command** | `npm run build` |
| **Output Directory** | `dist` |

### Vercel Environment Variables

| Variable | Value | Notes |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | `https://<your-backend>.onrender.com` | Render backend base URL with **no trailing slash**. Embedded at build time — redeploy Vercel if changed. |

After Vercel assigns your final `https://<your-frontend>.vercel.app` domain, verify that exact origin is listed inside Render's `CORS_ORIGINS` JSON array (without a trailing slash).

---

## 6. Post-Deployment Smoke Test Checklist

1. **Backend & DB Health:** `GET https://<render-backend>/api/health` returns `200 {"status":"ok","database":"connected"}`.
2. **SPA Deep Linking:** Open `https://<vercel-frontend>/categories` directly in a fresh browser tab and reload — page renders cleanly without a Vercel 404.
3. **Admin Login & Persistent Image Upload:** Sign in at `/login` with your provisioned `ADMIN` account, create an `ON_SALE` event at `/admin/events/new`, upload a poster (`JPG`/`PNG`/`WebP`), verify preview and `https://res.cloudinary.com/...` URL persistence across page reload.
4. **Customer Booking & Cancellation:** Sign up as a new customer, book GA or assigned seats, inspect the scannable QR entry pass at `/bookings/:id`, and cancel before event start to confirm inventory restoration.

---

## 7. Free-Tier Operational Limitations

- **Render Free Tier:** Spins down after 15 minutes of inactivity; the first request after sleep incurs a ~30–60 second cold-start delay.
- **Neon Free Tier:** Compute auto-suspends after 5 minutes of inactivity (~1–3 second wake-up delay handled via SQLAlchemy `pool_pre_ping=True`).
- **Demo Payment Scope:** Payment settlement is deferred by design (`CONFIRMED` immediately on booking), so public demo customers can book available inventory without checkout fees. Provision generous capacity on demo events and monitor inventory in `/admin`.
