# MarketSphere Incident Simulation Report & Operational Runbook (Assessment 15)

All incident scenarios below were executed and verified in **isolated local/test environments** (Docker PostgreSQL on `localhost:5433`, Docker Redis on `localhost:6379`, and Vitest unit/integration harnesses) without impacting Supabase or user data.

---

## Incident 1: Duplicate Payment Webhook Delivery
- **Scenario**: Payment provider (Razorpay/Simulator) delivers the same `payment.captured` webhook event twice due to network retry.
- **Reproduced**: Integration test `completes full order, webhook deduplication, shipment, delivery, return, refund cap, review, and settlement` (`apps/api/tests/integration/commerce-flow.test.ts`).
- **Diagnostic Evidence**: `PaymentWebhookEvent` enforces a unique `(provider, providerEventId)` constraint; second delivery returns `{ deduplicated: true }` with HTTP 200 without re-running `commitReservationsForOrder`.
- **Root Cause & Recovery**: Idempotency guard in `processVerifiedPaymentWebhook` prevents duplicate inventory commitment, duplicate commission entries, and duplicate confirmation emails.
- **Consistency Verified**: `onHandQty`, `committedQty`, and `PaymentAttempt` counts remain exact.

## Incident 2: Inventory Concurrency Conflict (Last-Unit Race)
- **Scenario**: Two customers attempt to check out the final 1 available unit simultaneously.
- **Reproduced**: Mandatory integration test `MANDATORY CONCURRENCY: allows only 1 of 2 simultaneous checkouts for the final unit`.
- **Diagnostic Evidence**: `Promise.all` executes two concurrent `POST /api/v1/checkout` calls; one succeeds (`201`) and one fails (`409 INSUFFICIENT_STOCK`).
- **Root Cause & Recovery**: `SELECT ... FOR UPDATE` row-level locking on `InventoryBalance` + PostgreSQL `CHECK` constraints (`chk_inv_non_negative`, `chk_inv_reserved_le_onhand`) prevent overselling.
- **Consistency Verified**: Final balance verified as `onHandQty=1, reservedQty=0, committedQty=1`.

## Incident 3: Redis Interruption
- **Scenario**: Redis becomes unreachable during catalog browsing or readiness checks.
- **Diagnostic Evidence**: `apps/api/src/lib/redis.ts` catches connection errors and sets `redisAvailable = false`, logging `"Redis connection unavailable; using fallback"`. `GET /health/ready` continues returning HTTP 200 `{ status: "ready", database: "ok", redis: "fallback" }`.
- **Recovery & Prevention**: Cache reads return `null` and fall through cleanly to PostgreSQL; Redis reconnects automatically with bounded backoff (`retryStrategy`).

## Incident 4: Python Pricing / Recommendation Service Timeout
- **Scenario**: Python FastAPI commerce engine (`localhost:8000` / `127.0.0.1:8000`) is slow or temporarily unavailable.
- **Diagnostic Evidence**: Express pricing/recommendation adapters apply `AbortSignal.timeout(...)` and fall back to deterministic TypeScript/SQL calculations so checkout and catalog pages remain operational.
- **Runbook**: Check `/health` on Python loopback (`127.0.0.1:8000`) or Render container logs; restart service if uvicorn worker exited.

## Incident 5: Worker Interruption & Stale Outbox Lease Recovery
- **Scenario**: Background worker crashes while an `OutboxEvent` is in `PROCESSING` state.
- **Diagnostic Evidence**: `apps/api/src/worker.ts` (`recoverStaleOutboxLeases`) resets `PROCESSING` rows older than 2 minutes back to `PENDING`, and `apps/api/src/server.ts` executes startup + 30s recovery sweeps.
- **Consistency Verified**: Outbox events are processed at-most-once per `EmailDeliveryLog.dedupeKey` (`outbox:<eventId>`).

## Incident 6: Failed Email Delivery & Non-Verified Sender
- **Scenario**: Transactional email fails due to provider error or missing `EMAIL_FROM` (reproduced with Brevo HTTP 400 `valid sender email required` before `EMAIL_FROM` was configured, and tested in `tests/unit/email-service.test.ts`).
- **Diagnostic Evidence**: `sendTransactionalEmail` records `status: "FAILED"` and `errorMessage` in `EmailDeliveryLog` without throwing into the order/payment transaction.
- **Recovery**: Configure verified `EMAIL_FROM` (and `EMAIL_FROM_NAME`/`EMAIL_FROM_ADDRESS` fallback in `env.ts`), then run `npm run email:verify` and `npm run email:test -- <authorized-recipient>`.
