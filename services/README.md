# Phase 2 Services (Deferred)

This directory is reserved for the Phase 2 Python services:

- `pricing-feed/`: Authoritative Python pricing and product feed engine (will replace the TypeScript `PricingEngine` adapter behind the Express pricing interface).
- `recommendations/`: FastAPI recommendation service consuming `UserActivitySignal` and purchase history from PostgreSQL.

Neither service is implemented in Phase 1. Clean REST/service boundaries and durable outbox events are prepared in `apps/api` and `packages/shared`.
