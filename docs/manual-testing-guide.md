# MarketSphere — Manual Frontend Testing Guide

Use this guide to manually verify all five user roles, Python commerce services, Razorpay Test Mode, EasyPost Test Mode, and Brevo transactional emails locally before deployment.

## 1. Single-Command Full-Stack Startup

Start the entire 6-container stack (`postgres`, `redis`, `commerce-engine`, `api`, `worker`, `web`) with one command:

```powershell
docker compose up -d --build
```

Check container health:

```powershell
docker compose ps
```

Stop the stack when finished (preserves persistent volumes):

```powershell
docker compose down
```

## 2. Application URLs & Demo Accounts

- **Frontend Storefront**: http://localhost:3000
- **Express API & Swagger Docs**: http://localhost:4000/api/v1/docs
- **Python Commerce Engine Health**: http://localhost:8000/health

Use the `SEED_PASSWORD` value configured in your local `apps/api/.env` for all seeded accounts:

| Role | Email | Portal |
|---|---|---|
| `CUSTOMER` | `rahul@marketsphere.test`, `priya@marketsphere.test` | `/account` |
| `SELLER` | `amit@marketsphere.test`, `neha@marketsphere.test`, `rohit@marketsphere.test` | `/seller` |
| `WAREHOUSE_OPERATOR` | `warehouse@marketsphere.test` | `/warehouse` |
| `SUPPORT_AGENT` | `support@marketsphere.test` | `/support` |
| `MARKETPLACE_ADMIN` | `admin@marketsphere.test` | `/admin` |

> **Verifying Real Brevo Emails**: Seeded `.test` accounts are intentionally skipped (`SKIPPED_SYNTHETIC`). To test real Brevo inbox delivery, register a new customer account on `/register` using a real email address you control (and ensure `EMAIL_FROM` in `apps/api/.env` matches your verified Brevo sender).

## 3. End-to-End Cross-Role Test Journey

1. **Seller Onboarding & Admin Approval**:
   - Register a new seller at `/register?role=seller`.
   - Sign in as `admin@marketsphere.test`, open **Admin Console → Sellers & Applications** (`/admin/sellers`), and click **Approve**.
2. **Seller Product Creation (0 Initial Stock) & Bulk CSV Import**:
   - Sign in as the approved seller. Notice the dedicated **Seller Center** sidebar (no customer cart or shopping nav).
   - Open **Products & SKUs** (`/seller/products`), create a product with brand, category, variants, and upload images. Newly created products begin with **0 available stock**.
   - Open **Bulk CSV Import** (`/seller/imports`) to preview and confirm a CSV import, and **Promotions** (`/seller/promotions`) to create a store coupon.
3. **Inbound Stock Shipment & Warehouse Receiving**:
   - In **Seller Center → Stock Shipments** (`/seller/shipments`), click **Send Stock to Warehouse**, select an active warehouse, SKU, and quantity (e.g. 20 units). Inventory remains 0 until received.
   - Sign in as `warehouse@marketsphere.test` in **Warehouse Workspace** (`/warehouse/inbound`), **Approve** the shipment.
   - Back in Seller Center (`/seller/shipments`), enter a carrier reference and click **Mark Dispatched**.
   - In Warehouse Workspace (`/warehouse/inbound`), click **Receive & Inspect**, enter accepted (e.g. 18) and damaged (e.g. 2) quantities, and confirm. Verify accepted units appear in **Inventory** (`/seller/inventory` and `/warehouse/inventory`) and on the public storefront!
4. **Customer Browse, Recommendations, Cart & Razorpay Test Checkout**:
   - Sign in as `rahul@marketsphere.test` (or a newly registered real-email customer).
   - Verify **Recommended for You** on `/` and **You May Also Like** on `/products/<slug>`.
   - Add items to `/cart`, apply coupon `WELCOME10` (orders ≥ ₹999), select/add an address on `/account/addresses`, and complete **Razorpay Test Checkout** on `/checkout`.
   - Verify non-customer roles (`SELLER`, `WAREHOUSE_OPERATOR`, `SUPPORT_AGENT`, `MARKETPLACE_ADMIN`) are blocked from `/cart` and `/checkout`.
5. **Warehouse Fulfillment & EasyPost/Internal Tracking**:
   - In **Warehouse Workspace → Fulfillment & Shipments** (`/warehouse/fulfillment`), click **Claim & Create Shipment**, then advance through `PICKED` → `PACKED` → `DISPATCHED` → `DELIVERED`.
   - Verify the tracking timeline on the customer's `/account/orders/<id>`.
6. **Customer Review, Return, Support Approval, Refund & Seller Settlement**:
   - On `/account/orders/<id>`, submit a **Verified Review** and a **Return Request**.
   - Sign in as `support@marketsphere.test` in **Support Workspace** (`/support`), claim tickets, test **Internal Note** vs customer reply, and **Approve** the return request.
   - In **Warehouse Workspace → Return Inspection** (`/warehouse/returns`), inspect the returned item (restockable vs damaged).
   - In **Support Workspace** (`/support`), click **Issue Refund**, and in **Admin Console → Commissions & Settlements** (`/admin/settlements`), click **Process Simulated Settlement Batch**.

## 4. Known Limitations & External Webhooks

- Localhost cannot receive external Razorpay or EasyPost webhooks directly without a tunnel (`ngrok`/Cloudflare Tunnel).
- Webhook endpoints prepared for deployment:
  - Razorpay: `POST /api/v1/payments/webhooks/razorpay` (`payment.captured`, `payment.failed`)
  - EasyPost: `POST /api/v1/shipping/webhooks/easypost` (`tracker.updated`)
