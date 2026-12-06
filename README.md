# MarketSphere

MarketSphere is a multi-vendor commerce, inventory reservation, and order management marketplace built with Next.js App Router, Express.js, TypeScript, Prisma ORM, PostgreSQL, and Redis.

## Repository Structure

```text
MarketSphere/
  apps/
    web/          # Next.js 15 App Router storefront & 5 role portals
    api/          # Express.js REST API (/api/v1), Prisma schema & seed
  packages/
    shared/       # Shared types, INR paise money math, IST dates, state maps
  services/       # Reserved for Phase 2 Python pricing & recommendation services
  infrastructure/ # Local Docker PostgreSQL init scripts
  docs/           # Architecture, ER diagram, state machines, assessment tracker
  .github/        # CODEOWNERS and PR template
```

## Local Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Start local PostgreSQL & Redis** (for local dev & isolated integration tests):
   ```bash
   docker compose up -d
   ```
3. **Configure environment files**:
   - Copy `apps/api/.env.example` to `apps/api/.env` and set `DATABASE_URL`, `DIRECT_URL`, `TEST_DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `SEED_PASSWORD`.
   - Copy `apps/web/.env.example` to `apps/web/.env.local`.
4. **Generate Prisma client, push/migrate schema, and apply SQL CHECK constraints**:
   ```bash
   npm run db:generate
   npm run db:migrate:deploy
   ```
5. **Seed demonstration data**:
   ```bash
   npm run db:seed
   ```
6. **Start development servers**:
   ```bash
   npm run dev:api   # http://localhost:4000 (Swagger docs at /api/v1/docs)
   npm run dev:web   # http://localhost:3000
   ```

## Verification Commands

- `npm run typecheck` — TypeScript check across `shared`, `api`, and `web`.
- `npm run lint` — ESLint across `api` and `web`.
- `npm run test:unit --workspace=@marketsphere/api` — Backend unit tests.
- `npm run test:integration --workspace=@marketsphere/api` — Real PostgreSQL integration tests (uses `TEST_DATABASE_URL`).
- `npm run test:web` — Frontend React Testing Library tests.
- `npm run build` — Production build for `shared`, `api`, and `web`.

## Transactional Email Providers

MarketSphere supports multiple providers behind a common `IEmailProvider` interface (`EMAIL_PROVIDER` in `apps/api/.env`):

- **`brevo`** (Recommended for Render free-tier deployment, which blocks outbound SMTP ports 25/465/587): Uses Brevo REST API over HTTPS (`BREVO_API_KEY`, `EMAIL_FROM`).
- **`smtp`** (Local development with Gmail SMTP): Uses Nodemailer (`SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_SECURE=false`, `SMTP_USER`, `SMTP_PASS` Google App Password, `EMAIL_FROM`).
- **`mailpit`** (Isolated local testing): Uses Nodemailer against `MAILPIT_HOST:MAILPIT_PORT`.
- **`console`** (Offline fallback): Logs transactional email metadata without external calls.

Verify connectivity and send a controlled test email:

```bash
npm run email:verify
npm run email:test -- you@yourdomain.com
```

## Known Limitations & Phase 2 Scope

- **Python Pricing & FastAPI Recommendations**: Deferred to Phase 2. Phase 1 uses `TypeScriptPricingEngine` behind `IPricingEngine` and records `UserActivitySignal` events for future consumption.
- **Third-Party Integrations**: Stripe Sandbox and Supabase Storage adapters are implemented and configurable via environment variables; when credentials are absent, local sandbox payment simulator and local `/uploads` storage are used.
- **Seed Product Images**: Locally generated WebP catalog assets are used in development; `apps/api/scripts/upload-seed-images.ts` uploads them to Supabase Storage when configured.
