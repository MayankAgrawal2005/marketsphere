# MarketSphere Architecture & State Transitions

## System Architecture

```mermaid
flowchart LR
  Web["Next.js App Router (apps/web)"] -->|REST /api/v1 + HttpOnly Cookies| API["Express.js API (apps/api)"]
  API -->|Prisma ORM| PG["PostgreSQL (Supabase / Local Docker)"]
  API -->|Catalog Cache| Redis["Redis 7"]
  API -->|Product Images| Storage["Supabase Storage / Local Uploads"]
  API -->|Sandbox Checkout| Payments["Stripe Sandbox / Local Simulator"]
  PG -->|Durable Outbox & Signals| Phase2["Phase 2 Python Pricing & FastAPI Recommendations"]
```

## Order State Transitions

`PENDING_PAYMENT` -> `CONFIRMED` -> `PROCESSING` -> `PARTIALLY_SHIPPED` / `SHIPPED` -> `PARTIALLY_DELIVERED` / `DELIVERED` -> `RETURNED`  
(`PENDING_PAYMENT`, `CONFIRMED`, `PROCESSING`, `PARTIALLY_SHIPPED` may transition to `CANCELLED` if unshipped quantities are eligible.)

## Inventory Semantics

- `availableQty = onHandQty - reservedQty - committedQty`
- Checkout atomically increments `reservedQty` with `SELECT ... FOR UPDATE` in deterministic `variantId` / `warehouseId` order.
- Payment confirmation atomically moves `reservedQty` -> `committedQty`.
- Shipment dispatch atomically decrements both `onHandQty` and `committedQty`.
- Expiry or cancellation atomically releases `reservedQty` back to available.
