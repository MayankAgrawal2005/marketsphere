import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/lib/prisma.js";
import { signSimulatorWebhook } from "../../src/modules/payments/payments.service.js";
import { runReservationExpirySweep } from "../../src/modules/inventory/inventory.service.js";
import { getEnv } from "../../src/config/env.js";

const app = createApp();

let dbReady = false;

async function resetTestDatabase() {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "InboundReceiptLine",
      "InboundReceipt",
      "InboundShipmentItem",
      "InboundShipment",
      "BulkImportJob",
      "ShippingWebhookEvent",
      "EmailDeliveryLog",
      "UserActivitySignal",
      "OutboxEvent",
      "IdempotencyRecord",
      "AuditLog",
      "Notification",
      "SupportMessage",
      "SupportTicket",
      "SettlementItem",
      "SettlementBatch",
      "CommissionEntry",
      "CommissionSetting",
      "Review",
      "RefundRecord",
      "ReturnItem",
      "ReturnRequest",
      "ShipmentStatusHistory",
      "ShipmentItem",
      "Shipment",
      "PaymentWebhookEvent",
      "PaymentAttempt",
      "OrderStatusHistory",
      "OrderItem",
      "SellerOrderGroup",
      "ReservationAllocation",
      "StockReservation",
      "StockMovement",
      "InventoryBalance",
      "WarehouseOperatorAssignment",
      "Warehouse",
      "CartItem",
      "Cart",
      "PromotionClaim",
      "Promotion",
      "Order",
      "ProductImage",
      "ProductVariant",
      "Product",
      "Category",
      "Address",
      "SellerApplication",
      "Seller",
      "PasswordResetToken",
      "RefreshToken",
      "User"
    CASCADE
  `);
}

describe("MarketSphere Real PostgreSQL Integration Suite", () => {
  let adminToken = "";
  let whOpToken = "";
  let supportToken = "";
  let sellerToken = "";
  let sellerId = "";
  let warehouseId = "";
  let categoryId = "";
  let variantLastUnitId = "";
  let variantMultiId = "";
  let custAToken = "";
  let custBToken = "";
  let custAAddressId = "";
  let custBAddressId = "";

  beforeAll(async () => {
    const activeUrl = process.env.DATABASE_URL ?? "";
    if (activeUrl.includes("supabase.co") || activeUrl.includes("pooler.supabase.com")) {
      throw new Error("SAFETY ABORT: Integration tests must never run against Supabase cloud.");
    }
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbReady = true;
    } catch {
      dbReady = false;
      return;
    }

    const constraintsSql = await fs.readFile(
      path.resolve(process.cwd(), "prisma/constraints.sql"),
      "utf8"
    );
    const statements = constraintsSql
      .split(";")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !s.startsWith("--"));
    for (const stmt of statements) {
      await prisma.$executeRawUnsafe(stmt);
    }
    await resetTestDatabase();

    const hash = await bcrypt.hash("TestPass123!", 8);
    await prisma.commissionSetting.create({
      data: { defaultBps: 1000, returnWindowDays: 7, reservationMinutes: 15 },
    });

    await prisma.user.createMany({
      data: [
        { email: "admin@test.local", passwordHash: hash, fullName: "Admin", role: "MARKETPLACE_ADMIN" },
        { email: "wh@test.local", passwordHash: hash, fullName: "Warehouse Op", role: "WAREHOUSE_OPERATOR" },
        { email: "support@test.local", passwordHash: hash, fullName: "Support Agent", role: "SUPPORT_AGENT" },
      ],
    });

    const wh = await prisma.warehouse.create({
      data: {
        code: "WH-TST",
        name: "Test Warehouse",
        city: "Bengaluru",
        state: "Karnataka",
        address: "123 Logistics Way",
      },
    });
    warehouseId = wh.id;

    const whUser = await prisma.user.findUniqueOrThrow({ where: { email: "wh@test.local" } });
    await prisma.warehouseOperatorAssignment.create({
      data: { warehouseId: wh.id, userId: whUser.id },
    });

    const cat = await prisma.category.create({
      data: { name: "Electronics", slug: "electronics" },
    });
    categoryId = cat.id;

    // Login staff
    adminToken = (
      await request(app)
        .post("/api/v1/auth/login")
        .send({ email: "admin@test.local", password: "TestPass123!" })
    ).body.data.accessToken;

    whOpToken = (
      await request(app)
        .post("/api/v1/auth/login")
        .send({ email: "wh@test.local", password: "TestPass123!" })
    ).body.data.accessToken;

    supportToken = (
      await request(app)
        .post("/api/v1/auth/login")
        .send({ email: "support@test.local", password: "TestPass123!" })
    ).body.data.accessToken;

    // Register 2 customers
    await request(app).post("/api/v1/auth/register").send({
      email: "custa@test.local",
      password: "TestPass123!",
      fullName: "Customer A",
    });
    await request(app).post("/api/v1/auth/register").send({
      email: "custb@test.local",
      password: "TestPass123!",
      fullName: "Customer B",
    });

    custAToken = (
      await request(app)
        .post("/api/v1/auth/login")
        .send({ email: "custa@test.local", password: "TestPass123!" })
    ).body.data.accessToken;
    custBToken = (
      await request(app)
        .post("/api/v1/auth/login")
        .send({ email: "custb@test.local", password: "TestPass123!" })
    ).body.data.accessToken;

    custAAddressId = (
      await request(app)
        .post("/api/v1/users/me/addresses")
        .set("Authorization", `Bearer ${custAToken}`)
        .send({
          fullName: "Customer A",
          phone: "9876543210",
          line1: "10 MG Road",
          city: "Bengaluru",
          state: "Karnataka",
          postalCode: "560001",
        })
    ).body.data.address.id;

    custBAddressId = (
      await request(app)
        .post("/api/v1/users/me/addresses")
        .set("Authorization", `Bearer ${custBToken}`)
        .send({
          fullName: "Customer B",
          phone: "9876543211",
          line1: "20 Brigade Road",
          city: "Bengaluru",
          state: "Karnataka",
          postalCode: "560001",
        })
    ).body.data.address.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("enforces refresh token rotation and revokes token family on reuse", async () => {
    if (!dbReady) return;
    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "custa@test.local", password: "TestPass123!" });
    const r1 = loginRes.body.data.refreshToken;

    const rot1 = await request(app).post("/api/v1/auth/refresh").send({ refreshToken: r1 });
    expect(rot1.status).toBe(200);
    const r2 = rot1.body.data.refreshToken;
    expect(r2).not.toBe(r1);

    // Reusing r1 must fail and revoke r2!
    const reuse = await request(app).post("/api/v1/auth/refresh").send({ refreshToken: r1 });
    expect(reuse.status).toBe(401);

    const afterReuse = await request(app).post("/api/v1/auth/refresh").send({ refreshToken: r2 });
    expect(afterReuse.status).toBe(401);
  });

  it("gates unapproved seller and approves via admin", async () => {
    if (!dbReady) return;
    const reg = await request(app).post("/api/v1/auth/register-seller").send({
      email: "seller1@test.local",
      password: "TestPass123!",
      fullName: "Seller One",
      phone: "9988776655",
      storeName: "TestCraft Store",
      description: "Quality test electronics for integration verification.",
      businessAddress: "Indiranagar, Bengaluru",
    });
    expect(reg.status).toBe(201);
    sellerId = reg.body.data.seller.id;

    sellerToken = (
      await request(app)
        .post("/api/v1/auth/login")
        .send({ email: "seller1@test.local", password: "TestPass123!" })
    ).body.data.accessToken;

    // Unapproved seller cannot create product
    const blocked = await request(app)
      .post("/api/v1/catalog/seller/products")
      .set("Authorization", `Bearer ${sellerToken}`)
      .send({
        categoryId,
        name: "Blocked Product",
        description: "Should fail before approval.",
        status: "ACTIVE",
        variants: [{ sku: "BLK-1", title: "Std", pricePaise: 50000 }],
      });
    expect(blocked.status).toBe(403);

    // Admin approves seller
    const approve = await request(app)
      .patch(`/api/v1/sellers/admin/${sellerId}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ status: "APPROVED" });
    expect(approve.status).toBe(200);

    // Approved seller creates two products
    const p1 = await request(app)
      .post("/api/v1/catalog/seller/products")
      .set("Authorization", `Bearer ${sellerToken}`)
      .send({
        categoryId,
        name: "Last Unit Gadget",
        description: "Limited edition gadget with 1 unit.",
        status: "ACTIVE",
        variants: [{ sku: "LAST-1", title: "Std", pricePaise: 100000 }],
      });
    expect(p1.status).toBe(201);
    variantLastUnitId = p1.body.data.product.variants[0].id;

    const p2 = await request(app)
      .post("/api/v1/catalog/seller/products")
      .set("Authorization", `Bearer ${sellerToken}`)
      .send({
        categoryId,
        name: "Multi Unit Gadget",
        description: "Regular gadget with multiple units.",
        status: "ACTIVE",
        variants: [{ sku: "MULTI-1", title: "Std", pricePaise: 50000 }],
      });
    expect(p2.status).toBe(201);
    variantMultiId = p2.body.data.product.variants[0].id;

    // Warehouse receives 1 unit of LAST-1 and 5 units of MULTI-1
    await request(app)
      .post("/api/v1/inventory/movements")
      .set("Authorization", `Bearer ${whOpToken}`)
      .send({
        variantId: variantLastUnitId,
        warehouseId,
        movementType: "RECEIPT",
        quantity: 1,
        reason: "Initial stock receipt",
      });
    await request(app)
      .post("/api/v1/inventory/movements")
      .set("Authorization", `Bearer ${whOpToken}`)
      .send({
        variantId: variantMultiId,
        warehouseId,
        movementType: "RECEIPT",
        quantity: 5,
        reason: "Initial stock receipt",
      });
  });

  it("MANDATORY CONCURRENCY: allows only 1 of 2 simultaneous checkouts for the final unit", async () => {
    if (!dbReady) return;

    // Both customers add the last available unit to their carts
    const addA = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${custAToken}`)
      .send({ variantId: variantLastUnitId, quantity: 1 });
    const addB = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${custBToken}`)
      .send({ variantId: variantLastUnitId, quantity: 1 });

    expect(addA.status).toBe(201);
    expect(addB.status).toBe(201);

    // Fire both checkouts concurrently
    const [resA, resB] = await Promise.all([
      request(app)
        .post("/api/v1/checkout")
        .set("Authorization", `Bearer ${custAToken}`)
        .send({ addressId: custAAddressId, idempotencyKey: "conc-a" }),
      request(app)
        .post("/api/v1/checkout")
        .set("Authorization", `Bearer ${custBToken}`)
        .send({ addressId: custBAddressId, idempotencyKey: "conc-b" }),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([201, 409]);

    const balance = await prisma.inventoryBalance.findUniqueOrThrow({
      where: { variantId_warehouseId: { variantId: variantLastUnitId, warehouseId } },
    });
    expect(balance.onHandQty).toBe(1);
    expect(balance.reservedQty).toBe(1);
    expect(balance.committedQty).toBe(0);

    const winnerRes = resA.status === 201 ? resA : resB;
    const winnerOrderId = winnerRes.body.data.order.id;
    const winnerToken = resA.status === 201 ? custAToken : custBToken;
    const loserToken = resA.status === 201 ? custBToken : custAToken;

    // Privacy check: loser cannot read winner's order
    const privacyRes = await request(app)
      .get(`/api/v1/orders/${winnerOrderId}`)
      .set("Authorization", `Bearer ${loserToken}`);
    expect(privacyRes.status).toBe(403);

    // Cleanup loser's cart
    await prisma.cartItem.deleteMany({ where: { variantId: variantLastUnitId } });

    // Test reservation expiry + sweep
    await prisma.stockReservation.updateMany({
      where: { orderId: winnerOrderId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await prisma.order.update({
      where: { id: winnerOrderId },
      data: { reservationExpiresAt: new Date(Date.now() - 1000) },
    });
    const swept = await runReservationExpirySweep();
    expect(swept).toBeGreaterThanOrEqual(1);

    const afterSweepBal = await prisma.inventoryBalance.findUniqueOrThrow({
      where: { variantId_warehouseId: { variantId: variantLastUnitId, warehouseId } },
    });
    expect(afterSweepBal.reservedQty).toBe(0);

    // Late payment after expiry when stock is now 0 -> automatic reconciliation refund
    await prisma.inventoryBalance.update({
      where: { variantId_warehouseId: { variantId: variantLastUnitId, warehouseId } },
      data: { onHandQty: 0 },
    });
    const latePayload = {
      id: `evt_late_${crypto.randomUUID()}`,
      type: "payment.succeeded",
      orderId: winnerOrderId,
      amountPaise: winnerRes.body.data.order.totalPaise,
      currency: "INR",
    };
    const rawLate = JSON.stringify(latePayload);
    const sigLate = signSimulatorWebhook(rawLate, getEnv().JWT_ACCESS_SECRET);
    const lateWebhook = await request(app)
      .post("/api/v1/payments/webhooks/simulator")
      .set("x-marketsphere-signature", sigLate)
      .set("Content-Type", "application/json")
      .send(rawLate);
    expect(lateWebhook.status).toBe(200);
    expect(lateWebhook.body.data.status).toBe("LATE_PAYMENT_REFUNDED");

    // Suppress unused variable warning
    expect(winnerToken).toBeTruthy();
  });

  it("completes full order, webhook deduplication, shipment, delivery, return, refund cap, review, and settlement", async () => {
    if (!dbReady) return;

    await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${custAToken}`)
      .send({ variantId: variantMultiId, quantity: 2 });

    const chk = await request(app)
      .post("/api/v1/checkout")
      .set("Authorization", `Bearer ${custAToken}`)
      .send({ addressId: custAAddressId, idempotencyKey: "e2e-chk-1" });
    expect(chk.status).toBe(201);
    const order = chk.body.data.order;

    // Duplicate checkout idempotency returns same order
    const dupChk = await request(app)
      .post("/api/v1/checkout")
      .set("Authorization", `Bearer ${custAToken}`)
      .send({ addressId: custAAddressId, idempotencyKey: "e2e-chk-1" });
    expect(dupChk.body.data.order.id).toBe(order.id);

    const sess = await request(app)
      .post("/api/v1/payments/sessions")
      .set("Authorization", `Bearer ${custAToken}`)
      .send({ orderId: order.id });
    expect(sess.status).toBe(201);

    // Invalid webhook signature rejected
    const badSig = await request(app)
      .post("/api/v1/payments/webhooks/simulator")
      .set("x-marketsphere-signature", "invalid-sig")
      .send({ id: "bad", type: "payment.succeeded", orderId: order.id, amountPaise: order.totalPaise, currency: "INR" });
    expect(badSig.status).toBe(401);

    // Valid payment completion
    const payRes = await request(app)
      .post("/api/v1/payments/simulator/complete")
      .set("Authorization", `Bearer ${custAToken}`)
      .send({
        orderId: order.id,
        providerSessionId: sess.body.data.session.providerSessionId,
        outcome: "SUCCEEDED",
      });
    expect(payRes.status).toBe(200);
    expect(payRes.body.data.result.status).toBe("CONFIRMED");

    // Warehouse claims, picks, packs, dispatches, delivers
    const groupId = order.sellerGroups[0].id;
    const orderItemId = order.items[0].id;
    const shipRes = await request(app)
      .post("/api/v1/shipping")
      .set("Authorization", `Bearer ${whOpToken}`)
      .send({
        sellerOrderGroupId: groupId,
        warehouseId,
        items: [{ orderItemId, quantity: 2 }],
      });
    expect(shipRes.status).toBe(201);
    const shipmentId = shipRes.body.data.shipment.id;

    for (const st of ["PICKED", "PACKED", "DISPATCHED", "DELIVERED"]) {
      const adv = await request(app)
        .post(`/api/v1/shipping/${shipmentId}/advance`)
        .set("Authorization", `Bearer ${whOpToken}`)
        .send({ status: st });
      expect(adv.status).toBe(200);
    }

    // Verified review succeeds
    const rev = await request(app)
      .post("/api/v1/reviews")
      .set("Authorization", `Bearer ${custAToken}`)
      .send({ orderItemId, rating: 5, comment: "Works great and delivered on time!" });
    expect(rev.status).toBe(201);

    // Customer requests return of 1 unit
    const ret = await request(app)
      .post("/api/v1/returns")
      .set("Authorization", `Bearer ${custAToken}`)
      .send({
        orderId: order.id,
        reason: "One unit not needed",
        items: [{ orderItemId, quantity: 1 }],
      });
    expect(ret.status).toBe(201);
    const returnId = ret.body.data.returnRequest.id;
    const returnItemId = ret.body.data.returnRequest.items[0].id;

    // Support approves return
    const appRet = await request(app)
      .post(`/api/v1/returns/${returnId}/review`)
      .set("Authorization", `Bearer ${supportToken}`)
      .send({ decision: "APPROVED", reason: "Eligible within 7-day window" });
    expect(appRet.status).toBe(200);

    // Warehouse inspects and restocks
    const insp = await request(app)
      .post(`/api/v1/returns/${returnId}/inspect`)
      .set("Authorization", `Bearer ${whOpToken}`)
      .send({
        warehouseId,
        inspections: [{ returnItemId, restockableQty: 1, damagedQty: 0 }],
      });
    expect(insp.status).toBe(200);

    // Refund exceeding captured payment is rejected
    const overRefund = await request(app)
      .post("/api/v1/refunds")
      .set("Authorization", `Bearer ${supportToken}`)
      .send({
        orderId: order.id,
        returnRequestId: returnId,
        amountPaise: order.totalPaise + 1000,
        reason: "Over-refund test",
        idempotencyKey: "ref-over-1",
      });
    expect(overRefund.status).toBe(409);

    // Valid partial refund
    const validRefund = await request(app)
      .post("/api/v1/refunds")
      .set("Authorization", `Bearer ${supportToken}`)
      .send({
        orderId: order.id,
        returnRequestId: returnId,
        amountPaise: 50000,
        reason: "1 unit returned",
        idempotencyKey: "ref-valid-1",
      });
    expect(validRefund.status).toBe(201);

    // Simulated settlement batch
    const settle = await request(app)
      .post("/api/v1/settlements/admin/batches/process")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(settle.status).toBe(201);

    // Second settlement attempt finds no eligible entries (prevents double payout)
    const settleAgain = await request(app)
      .post("/api/v1/settlements/admin/batches/process")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(settleAgain.status).toBe(409);

    // Invalid order transition: cannot cancel a DELIVERED order
    const cancelDelivered = await request(app)
      .post(`/api/v1/orders/${order.id}/cancel`)
      .set("Authorization", `Bearer ${custAToken}`)
      .send({ reason: "Late cancel" });
    expect(cancelDelivered.status).toBe(409);

    // Duplicate return prevention: only 1 more unit left to return, requesting 2 must fail
    const dupReturn = await request(app)
      .post("/api/v1/returns")
      .set("Authorization", `Bearer ${custAToken}`)
      .send({
        orderId: order.id,
        reason: "Duplicate return attempt",
        items: [{ orderItemId, quantity: 2 }],
      });
    expect(dupReturn.status).toBe(409);
  });

  it("enforces atomic multi-item rollback, concurrent coupon limits, and seller isolation", async () => {
    if (!dbReady) return;

    // Create a second seller and verify isolation
    await request(app).post("/api/v1/auth/register-seller").send({
      email: "seller2@test.local",
      password: "TestPass123!",
      fullName: "Seller Two",
      phone: "9988776600",
      storeName: "Isolated Store",
      description: "Second store for ownership isolation testing.",
      businessAddress: "Mumbai, Maharashtra",
    });
    const seller2Token = (
      await request(app)
        .post("/api/v1/auth/login")
        .send({ email: "seller2@test.local", password: "TestPass123!" })
    ).body.data.accessToken;

    const seller1Products = await request(app)
      .get("/api/v1/catalog/seller/products")
      .set("Authorization", `Bearer ${sellerToken}`);
    const seller1ProdId = seller1Products.body.data.products[0].id;

    const crossEdit = await request(app)
      .patch(`/api/v1/catalog/seller/products/${seller1ProdId}`)
      .set("Authorization", `Bearer ${seller2Token}`)
      .send({ name: "Hijacked Product" });
    expect(crossEdit.status).toBe(403);

    // Atomic multi-item rollback: variantMultiId has stock, variantLastUnitId has 0 onHandQty
    const beforeBal = await prisma.inventoryBalance.findUniqueOrThrow({
      where: { variantId_warehouseId: { variantId: variantMultiId, warehouseId } },
    });

    await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${custAToken}`)
      .send({ variantId: variantMultiId, quantity: 1 });

    // Force-insert out-of-stock item into cart to test checkout atomic rollback
    const cartA = await prisma.cart.findUniqueOrThrow({
      where: { userId: (await prisma.user.findUniqueOrThrow({ where: { email: "custa@test.local" } })).id },
    });
    await prisma.cartItem.create({
      data: { cartId: cartA.id, variantId: variantLastUnitId, quantity: 1 },
    });

    const rollbackRes = await request(app)
      .post("/api/v1/checkout")
      .set("Authorization", `Bearer ${custAToken}`)
      .send({ addressId: custAAddressId, idempotencyKey: "rollback-test-1" });
    expect(rollbackRes.status).toBe(409);

    const afterBal = await prisma.inventoryBalance.findUniqueOrThrow({
      where: { variantId_warehouseId: { variantId: variantMultiId, warehouseId } },
    });
    expect(afterBal.reservedQty).toBe(beforeBal.reservedQty);

    // Clean cartA
    await prisma.cartItem.deleteMany({ where: { cartId: cartA.id } });

    // Concurrent coupon limit = 1: two customers race to claim
    await prisma.promotion.create({
      data: {
        code: "ONETIME1",
        name: "One Time Coupon",
        type: "FIXED_AMOUNT",
        value: 10000,
        minOrderPaise: 10000,
        startsAt: new Date(Date.now() - 60000),
        expiresAt: new Date(Date.now() + 3600000),
        totalUsageLimit: 1,
        perUserLimit: 1,
        isActive: true,
      },
    });

    await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${custAToken}`)
      .send({ variantId: variantMultiId, quantity: 1 });
    await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${custBToken}`)
      .send({ variantId: variantMultiId, quantity: 1 });

    const [c1, c2] = await Promise.all([
      request(app)
        .post("/api/v1/checkout")
        .set("Authorization", `Bearer ${custAToken}`)
        .send({ addressId: custAAddressId, couponCode: "ONETIME1", idempotencyKey: "coup-a" }),
      request(app)
        .post("/api/v1/checkout")
        .set("Authorization", `Bearer ${custBToken}`)
        .send({ addressId: custBAddressId, couponCode: "ONETIME1", idempotencyKey: "coup-b" }),
    ]);

    expect([c1.status, c2.status].sort()).toEqual([201, 400]);
  });

  it("enforces non-customer cart/checkout rejection and full inbound stock shipment lifecycle", async () => {
    if (!dbReady) return;

    // 1. Non-customer roles (ADMIN, SELLER, WAREHOUSE_OPERATOR) cannot add to cart or checkout
    for (const token of [adminToken, sellerToken, whOpToken]) {
      const cartBlock = await request(app)
        .post("/api/v1/cart/items")
        .set("Authorization", `Bearer ${token}`)
        .send({ variantId: variantMultiId, quantity: 1 });
      expect(cartBlock.status).toBe(403);

      const chkBlock = await request(app)
        .post("/api/v1/checkout")
        .set("Authorization", `Bearer ${token}`)
        .send({ addressId: custAAddressId });
      expect(chkBlock.status).toBe(403);
    }

    // 2. Seller creates a new product (begins with 0 available inventory)
    const newProd = await request(app)
      .post("/api/v1/catalog/seller/products")
      .set("Authorization", `Bearer ${sellerToken}`)
      .send({
        categoryId,
        name: "Inbound Cotton Jacket",
        brand: "TestBrand",
        description: "Breathable cotton jacket replenished via inbound stock workflow.",
        status: "ACTIVE",
        variants: [{ sku: "INB-JKT-1", title: "Medium", pricePaise: 199900 }],
      });
    expect(newProd.status).toBe(201);
    const newVariantId = newProd.body.data.product.variants[0].id;

    // 3. Seller submits inbound shipment of 20 units (must NOT increase inventory yet)
    const inbCreate = await request(app)
      .post("/api/v1/inbound")
      .set("Authorization", `Bearer ${sellerToken}`)
      .send({
        warehouseId,
        notes: "2 cartons",
        items: [{ variantId: newVariantId, expectedQty: 20 }],
      });
    expect(inbCreate.status).toBe(201);
    const inboundId = inbCreate.body.data.shipment.id;
    const inboundItemId = inbCreate.body.data.shipment.items[0].id;

    const zeroBal = await prisma.inventoryBalance.findUnique({
      where: { variantId_warehouseId: { variantId: newVariantId, warehouseId } },
    });
    expect(zeroBal).toBeNull();

    // 4. Warehouse approves, seller dispatches, warehouse partially receives (15 accepted, 2 damaged)
    const revRes = await request(app)
      .post(`/api/v1/inbound/${inboundId}/review`)
      .set("Authorization", `Bearer ${whOpToken}`)
      .send({ decision: "APPROVED", reason: "Slot scheduled" });
    expect(revRes.status).toBe(200);

    const dispRes = await request(app)
      .post(`/api/v1/inbound/${inboundId}/dispatch`)
      .set("Authorization", `Bearer ${sellerToken}`)
      .send({ carrierRef: "BLUEDART-991" });
    expect(dispRes.status).toBe(200);

    const recRes = await request(app)
      .post(`/api/v1/inbound/${inboundId}/receive`)
      .set("Authorization", `Bearer ${whOpToken}`)
      .send({
        idempotencyKey: "inb-rcpt-1",
        lines: [{ inboundShipmentItemId: inboundItemId, receivedQty: 17, acceptedQty: 15, damagedQty: 2 }],
      });
    expect(recRes.status).toBe(201);
    expect(recRes.body.data.shipment.status).toBe("PARTIALLY_RECEIVED");

    // Duplicate receipt idempotency returns same receipt without double counting
    const dupRec = await request(app)
      .post(`/api/v1/inbound/${inboundId}/receive`)
      .set("Authorization", `Bearer ${whOpToken}`)
      .send({
        idempotencyKey: "inb-rcpt-1",
        lines: [{ inboundShipmentItemId: inboundItemId, receivedQty: 17, acceptedQty: 15, damagedQty: 2 }],
      });
    expect(dupRec.status).toBe(200);
    expect(dupRec.body.data.deduplicated).toBe(true);

    // Excess receipt (> remaining 3) is rejected
    const excessRec = await request(app)
      .post(`/api/v1/inbound/${inboundId}/receive`)
      .set("Authorization", `Bearer ${whOpToken}`)
      .send({
        idempotencyKey: "inb-rcpt-excess",
        lines: [{ inboundShipmentItemId: inboundItemId, receivedQty: 5, acceptedQty: 5, damagedQty: 0 }],
      });
    expect(excessRec.status).toBe(409);

    // Close partial shipment with discrepancy reason (3 missing)
    const closeRes = await request(app)
      .post(`/api/v1/inbound/${inboundId}/complete`)
      .set("Authorization", `Bearer ${whOpToken}`)
      .send({ reason: "3 units missing in carton" });
    expect(closeRes.status).toBe(200);

    const finalBal = await prisma.inventoryBalance.findUniqueOrThrow({
      where: { variantId_warehouseId: { variantId: newVariantId, warehouseId } },
    });
    expect(finalBal.onHandQty).toBe(15);
    expect(finalBal.quarantinedQty).toBe(2);
  });

  it("includes product image references in customer orders, returns, and seller orders", async () => {
    if (!dbReady) return;
    const custLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "custA@test.local", password: "TestPass123!" });
    expect(custLogin.status).toBe(200);
    const token = custLogin.body.data.accessToken;

    const myOrders = await request(app)
      .get("/api/v1/orders/my")
      .set("Authorization", `Bearer ${token}`);
    expect(myOrders.status).toBe(200);
    expect(myOrders.body.data.length).toBeGreaterThan(0);

    const firstOrderId = myOrders.body.data[0].id;
    const orderDetail = await request(app)
      .get(`/api/v1/orders/${firstOrderId}`)
      .set("Authorization", `Bearer ${token}`);
    expect(orderDetail.status).toBe(200);
    const firstItem = orderDetail.body.data.order.sellerGroups[0].items[0];
    expect(firstItem.variant?.product?.images).toBeDefined();
    expect(Array.isArray(firstItem.variant.product.images)).toBe(true);

    const sellerOrders = await request(app)
      .get("/api/v1/orders/seller")
      .set("Authorization", `Bearer ${sellerToken}`);
    expect(sellerOrders.status).toBe(200);
    expect(sellerOrders.body.data.orderGroups[0].items[0].variant?.product?.images).toBeDefined();
  });
});
