# MarketSphere — Manual Frontend Testing Guide

Use this guide to manually verify all five user roles, Python commerce services, Razorpay Test Mode, EasyPost Test Mode, and Brevo transactional emails locally before deployment.

## 1. Local Startup Commands

1. **Ensure Docker PostgreSQL & Redis are running**:
   ```powershell
   docker compose up -d postgres redis
   ```
2. **Start the Python Commerce Engine** (Terminal 1):
   ```powershell
   services/commerce-engine/.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir services/commerce-engine --port 8000
   ```
3. **Start the Express API** (Terminal 2):
   ```powershell
   npm run dev:api
   ```
4. **Start the Background Worker** (Terminal 3):
   ```powershell
   npm run dev:worker
   ```
5. **Start the Next.js Frontend** (Terminal 4):
   ```powershell
   npm run dev:web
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
   - Sign in as `admin@marketsphere.test`, open `/admin/sellers`, and click **Approve**.
2. **Seller Catalog & Bulk CSV Import**:
   - Sign in as the approved seller (`amit@marketsphere.test` or your new seller).
   - Open `/seller/products` to create a product, upload a JPEG/PNG/WebP photo, and verify it appears on `/products`.
   - Open `/seller/imports`, download the CSV template, upload a CSV with both valid and invalid rows, inspect row-level errors, and confirm import.
3. **Customer Browse, Recommendations, Cart & Razorpay Test Checkout**:
   - Browse `/`, `/products`, and `/products/<slug>`. Observe **Recommended for You** and **You May Also Like** update after viewing/carting items.
   - Add items from multiple sellers to `/cart`, apply coupon `WELCOME10` (orders ≥ ₹999), select/add a delivery address, and click **Confirm & Proceed to Payment**.
   - Complete the **Razorpay Test Checkout** using Razorpay's test UPI (`success@razorpay`) or test card. Verify the order transitions to `CONFIRMED` on `/account/orders/<id>`.
4. **Warehouse Fulfillment & EasyPost/Internal Tracking**:
   - Sign in as `warehouse@marketsphere.test`, open `/warehouse`, click **Claim & Create Shipment**, and advance through `PICKED` → `PACKED` → `DISPATCHED` → `DELIVERED`.
   - Verify the tracking number and timeline appear on the customer's `/account/orders/<id>`.
5. **Customer Review, Return, Support Approval, Refund & Seller Settlement**:
   - As the customer on `/account/orders/<id>`, submit a **Verified Review** and a **Return Request**.
   - Sign in as `support@marketsphere.test` on `/support`, approve the return request, and claim/reply to a support ticket.
   - Sign in as `admin@marketsphere.test` on `/admin/settlements` and click **Process Simulated Settlement Batch**. Verify the seller's `/seller/settlements` statement reflects the settled batch.

## 4. Known Limitations & External Webhooks

- Localhost cannot receive external Razorpay or EasyPost webhooks directly without a tunnel (`ngrok`/Cloudflare Tunnel).
- Webhook endpoints prepared for deployment:
  - Razorpay: `POST /api/v1/payments/webhooks/razorpay` (`payment.captured`, `payment.failed`)
  - EasyPost: `POST /api/v1/shipping/webhooks/easypost` (`tracker.updated`)
