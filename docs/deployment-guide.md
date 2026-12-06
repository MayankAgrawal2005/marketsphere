# MarketSphere Free-Tier Cloud Deployment Guide

This guide covers deploying MarketSphere using **free-tier cloud services only**:
- **Frontend**: Vercel Hobby (`apps/web`)
- **Backend + Python Commerce Engine**: Render Free Web Service (`Dockerfile.render` + `render.yaml`)
- **Database & Object Storage**: Existing Supabase Free PostgreSQL + Supabase Storage
- **Redis Cache**: Upstash Redis Free (`rediss://` TLS)
- **Email**: Brevo REST API over HTTPS
- **Payments**: Razorpay Test Mode
- **Shipping**: EasyPost Test Mode

---

## 1. Upstash Redis Free Setup

1. Create a free Redis database in Upstash (`ap-south-1` or nearest region to Supabase/Render).
2. Copy the **TLS Redis TCP connection string** (`rediss://default:<password>@<host>:<port>`).
   - **Do NOT** use the Upstash HTTPS REST URL as `REDIS_URL`.
3. `apps/api/src/lib/redis.ts` automatically enables `tls: { rejectUnauthorized: true }` for `rediss://` URLs.
4. `apps/api/src/worker.ts` automatically avoids high-frequency BullMQ polling when `REDIS_URL` starts with `rediss://`, preserving Upstash Free command quotas while PostgreSQL remains the durable authority.

---

## 2. Render Free Backend Setup

1. Connect `https://github.com/MayankAgrawal2005/marketsphere.git` in Render → **New Web Service** (or use **Blueprint** with `render.yaml`).
2. **Settings**:
   - **Runtime**: Docker
   - **Dockerfile Path**: `./Dockerfile.render`
   - **Plan**: Free
   - **Health Check Path**: `/health/ready`
3. **Secret File (Strict Supabase TLS)**:
   - Upload `apps/api/certs/prod-ca-2021.crt` as a Render **Secret File** named `supabase-ca.crt` (mounted at `/etc/secrets/supabase-ca.crt`).
4. **Required Environment Variables on Render**:
   - `NODE_ENV=production`
   - `PORT=4000`
   - `PYTHON_SERVICE_URL=http://127.0.0.1:8000`
   - `DATABASE_CA_CERT_PATH=/etc/secrets/supabase-ca.crt`
   - `DATABASE_URL` & `DIRECT_URL` (Supabase pooler & direct connection strings)
   - `REDIS_URL` (`rediss://...` from Upstash)
   - `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (strong random 32+ char secrets)
   - `INTERNAL_SERVICE_SECRET` (strong random shared secret between Express and loopback FastAPI)
   - `STORAGE_PROVIDER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`
   - `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `EMAIL_FROM=MarketSphere <your-verified-sender@domain>`
   - `PAYMENT_PROVIDER=razorpay`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
   - `SHIPPING_PROVIDER=easypost_test`, `EASYPOST_API_KEY`, `EASYPOST_WEBHOOK_SECRET`
   - `FRONTEND_URL=https://<your-vercel-app>.vercel.app`
   - `COOKIE_SECURE=true`

> **Note on Render Free Sleep**: Render Free sleeps after 15 minutes of inactivity. On wake-up, `apps/api/src/server.ts` runs a startup recovery sweep (and periodic 30s sweepers while awake) to reclaim expired inventory reservations and process pending outbox emails.

---

## 3. Vercel Hobby Frontend Setup

1. Import `https://github.com/MayankAgrawal2005/marketsphere.git` in Vercel.
2. **Project Settings**:
   - **Root Directory**: `apps/web`
   - **Install Command**: `npm install` (from monorepo root) or leave default if root workspace resolves `@marketsphere/shared`
   - **Build Command**: `npm run build:shared && npm run build:web` (if Root Directory is `.`, set Output Directory to `apps/web/.next`)
3. **Environment Variables on Vercel**:
   - `BACKEND_ORIGIN=https://<your-render-service>.onrender.com` (server-side rewrite target in `apps/web/next.config.ts`)
   - `NEXT_PUBLIC_API_URL=/api/v1` (enables same-origin `HttpOnly` cookie auth & refresh rotation across Vercel and Render without third-party cookie blocking)
4. **Never** place `DATABASE_URL`, `JWT_*`, `BREVO_API_KEY`, `RAZORPAY_KEY_SECRET`, or `EASYPOST_API_KEY` on Vercel.

---

## 4. Webhook Configuration (After Render URL is Live)

- **Razorpay Test Mode Webhook**:
  - URL: `https://<your-render-service>.onrender.com/api/v1/payments/webhooks/razorpay`
  - Events: `payment.captured`, `payment.failed`, `refund.processed`
  - Secret: Must match `RAZORPAY_WEBHOOK_SECRET` on Render.
- **EasyPost Test Mode Webhook**:
  - URL: `https://<your-render-service>.onrender.com/api/v1/shipping/webhooks/easypost`
  - Secret: Must match `EASYPOST_WEBHOOK_SECRET` on Render (validated via `X-Hmac-Signature`).

---

## 5. Database Backup & Rollback Procedure

- **Safe Migration**: Always run `npm run db:migrate:deploy --workspace=@marketsphere/api` from an authorized machine with `DIRECT_URL` before deploying breaking schema changes. Never run `prisma migrate reset` on Supabase.
- **Backup**: Export schema + data via `pg_dump "$DIRECT_URL" --format=custom --file=marketsphere_backup.dump` (never commit `.dump` files). Restore into an isolated local Postgres with `pg_restore`.
- **Rollback**: Redeploy the previous healthy commit in Vercel and Render dashboards.
