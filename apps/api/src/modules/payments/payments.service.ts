import crypto from "node:crypto";
import Stripe from "stripe";
import { getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { enqueueOutboxEvent } from "../../lib/outbox.js";
import { recordAuditLog } from "../../lib/audit.js";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";
import {
  commitReservationsForOrder,
  reserveStockForOrder,
} from "../inventory/inventory.service.js";
import { logger } from "../../lib/logger.js";

export interface PaymentSessionResult {
  attemptId: string;
  provider: "stripe_sandbox" | "razorpay_test" | "local_simulator";
  providerSessionId: string;
  checkoutUrl: string | null;
  razorpayKeyId?: string;
  amountPaise?: number;
  currency?: string;
  orderNumber?: string;
  isSimulated: boolean;
}

export async function createPaymentSession(
  orderId: string,
  userId: string,
  idempotencyKey?: string
): Promise<PaymentSessionResult> {
  const env = getEnv();
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });
  if (!order) throw new NotFoundError("Order not found.");
  if (order.customerId !== userId) throw new ForbiddenError();
  if (order.paymentStatus === "SUCCEEDED") {
    throw new ConflictError("This order has already been paid.", "ALREADY_PAID");
  }
  if (order.status === "CANCELLED") {
    throw new ConflictError("This order has been cancelled.", "ORDER_CANCELLED");
  }

  const key = idempotencyKey ?? `pay-${order.id}-${crypto.randomUUID()}`;
  const existing = await prisma.paymentAttempt.findUnique({ where: { idempotencyKey: key } });
  if (existing) {
    return {
      attemptId: existing.id,
      provider: existing.provider as PaymentSessionResult["provider"],
      providerSessionId: existing.providerSessionId ?? existing.id,
      checkoutUrl: (existing.metadata as { checkoutUrl?: string } | null)?.checkoutUrl ?? null,
      razorpayKeyId:
        existing.provider === "razorpay_test" ? env.RAZORPAY_KEY_ID : undefined,
      amountPaise: existing.amountPaise,
      currency: existing.currency,
      orderNumber: order.orderNumber,
      isSimulated: existing.provider === "local_simulator",
    };
  }

  if (env.PAYMENT_PROVIDER === "razorpay" || env.PAYMENT_PROVIDER === "razorpay_test") {
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
      throw new BadRequestError("Razorpay test credentials are not configured.");
    }
    const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString("base64");
    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: order.totalPaise,
        currency: "INR",
        receipt: order.orderNumber,
        notes: {
          app: "marketsphere",
          orderId: order.id,
          orderNumber: order.orderNumber,
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const rzpJson = (await rzpRes.json().catch(() => null)) as { id?: string; error?: { description?: string } } | null;
    if (!rzpRes.ok || !rzpJson?.id) {
      throw new BadRequestError(
        rzpJson?.error?.description ?? "Could not initialize Razorpay test payment order.",
        "RAZORPAY_ORDER_FAILED"
      );
    }

    const attempt = await prisma.paymentAttempt.create({
      data: {
        orderId: order.id,
        provider: "razorpay_test",
        providerSessionId: rzpJson.id,
        amountPaise: order.totalPaise,
        currency: "INR",
        status: "REQUIRES_ACTION",
        idempotencyKey: key,
        metadata: { razorpayOrderId: rzpJson.id },
      },
    });

    return {
      attemptId: attempt.id,
      provider: "razorpay_test",
      providerSessionId: rzpJson.id,
      checkoutUrl: null,
      razorpayKeyId: env.RAZORPAY_KEY_ID,
      amountPaise: order.totalPaise,
      currency: "INR",
      orderNumber: order.orderNumber,
      isSimulated: false,
    };
  }

  if (env.PAYMENT_PROVIDER === "stripe_sandbox" && env.STRIPE_SECRET_KEY) {
    const stripe = new Stripe(env.STRIPE_SECRET_KEY);
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      currency: "inr",
      line_items: order.items.map((item) => ({
        price_data: {
          currency: "inr",
          product_data: { name: `${item.productNameSnapshot} (${item.variantTitleSnapshot})` },
          unit_amount: item.unitPricePaise,
        },
        quantity: item.quantity,
      })),
      metadata: { orderId: order.id, orderNumber: order.orderNumber },
      success_url: `${env.FRONTEND_URL}/orders/${order.id}?payment=pending`,
      cancel_url: `${env.FRONTEND_URL}/orders/${order.id}?payment=cancelled`,
    });

    const attempt = await prisma.paymentAttempt.create({
      data: {
        orderId: order.id,
        provider: "stripe_sandbox",
        providerSessionId: session.id,
        amountPaise: order.totalPaise,
        currency: "INR",
        status: "REQUIRES_ACTION",
        idempotencyKey: key,
        metadata: { checkoutUrl: session.url },
      },
    });

    return {
      attemptId: attempt.id,
      provider: "stripe_sandbox",
      providerSessionId: session.id,
      checkoutUrl: session.url,
      isSimulated: false,
    };
  }

  // Explicitly identified Local Sandbox Simulator when Stripe keys are unavailable
  const sessionId = `sim_sess_${crypto.randomUUID()}`;
  const attempt = await prisma.paymentAttempt.create({
    data: {
      orderId: order.id,
      provider: "local_simulator",
      providerSessionId: sessionId,
      amountPaise: order.totalPaise,
      currency: "INR",
      status: "REQUIRES_ACTION",
      idempotencyKey: key,
      metadata: { isSimulated: true },
    },
  });

  return {
    attemptId: attempt.id,
    provider: "local_simulator",
    providerSessionId: sessionId,
    checkoutUrl: null,
    isSimulated: true,
  };
}

export function signSimulatorWebhook(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export function verifySimulatorWebhook(payload: string, signature: string | undefined): boolean {
  if (!signature) return false;
  const secret = getEnv().JWT_ACCESS_SECRET;
  const expected = signSimulatorWebhook(payload, secret);
  if (signature.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

export async function processVerifiedPaymentWebhook(input: {
  provider: string;
  providerEventId: string;
  eventType: "payment.succeeded" | "payment.failed" | "payment.cancelled";
  orderId: string;
  providerSessionId?: string;
  providerPaymentId?: string;
  amountPaise: number;
  currency: string;
  rawPayload: unknown;
}) {
  return prisma.$transaction(async (tx) => {
    // 1. Deduplicate webhook event
    const existingEvent = await tx.paymentWebhookEvent.findUnique({
      where: { providerEventId: input.providerEventId },
    });
    if (existingEvent) {
      return { deduplicated: true, status: "ALREADY_PROCESSED" };
    }

    await tx.paymentWebhookEvent.create({
      data: {
        provider: input.provider,
        providerEventId: input.providerEventId,
        eventType: input.eventType,
        payload: input.rawPayload as never,
      },
    });

    const order = await tx.order.findUnique({
      where: { id: input.orderId },
      include: {
        customer: { select: { id: true, email: true, fullName: true } },
        items: true,
        reservations: true,
        sellerGroups: true,
      },
    });

    if (!order) {
      throw new NotFoundError("Order referenced by payment event was not found.");
    }

    // 2. Verify amount and currency
    if (input.amountPaise !== order.totalPaise || input.currency.toUpperCase() !== order.currency) {
      throw new BadRequestError("Payment amount or currency mismatch.", "PAYMENT_MISMATCH");
    }

    const attempt = input.providerSessionId
      ? await tx.paymentAttempt.findUnique({ where: { providerSessionId: input.providerSessionId } })
      : await tx.paymentAttempt.findFirst({ where: { orderId: order.id }, orderBy: { createdAt: "desc" } });

    if (input.eventType === "payment.failed" || input.eventType === "payment.cancelled") {
      if (attempt && attempt.status !== "SUCCEEDED") {
        await tx.paymentAttempt.update({
          where: { id: attempt.id },
          data: { status: input.eventType === "payment.failed" ? "FAILED" : "CANCELLED" },
        });
      }
      if (order.paymentStatus === "PENDING") {
        await tx.order.update({
          where: { id: order.id },
          data: { paymentStatus: input.eventType === "payment.failed" ? "FAILED" : "CANCELLED" },
        });
      }
      await enqueueOutboxEvent(
        "EMAIL_PAYMENT_FAILED",
        "Order",
        order.id,
        {
          email: order.customer.email,
          customerName: order.customer.fullName,
          orderNumber: order.orderNumber,
          totalPaise: order.totalPaise,
        },
        tx
      );
      return { deduplicated: false, status: "PAYMENT_NOT_SUCCEEDED" };
    }

    // Idempotent check if already confirmed
    if (order.paymentStatus === "SUCCEEDED" && order.status !== "PENDING_PAYMENT") {
      return { deduplicated: true, status: "ORDER_ALREADY_CONFIRMED" };
    }

    // 3. Handle late payment after reservation expiry safely
    const hasActiveReservations = order.reservations.some(
      (r) => r.status === "ACTIVE" && r.expiresAt > new Date()
    );

    if (!hasActiveReservations) {
      // Attempt atomic re-reservation
      try {
        // Delete old expired/released reservation rows for this order so unique(orderId, variantId) allows fresh ones
        await tx.stockReservation.deleteMany({
          where: { orderId: order.id, status: { in: ["EXPIRED", "RELEASED"] } },
        });
        await reserveStockForOrder(
          tx,
          order.id,
          order.items.map((i) => ({
            variantId: i.variantId,
            quantity: i.quantity,
            productName: i.productNameSnapshot,
          })),
          new Date(Date.now() + 15 * 60 * 1000),
          order.customerId
        );
      } catch {
        // Unfulfillable after late payment -> initiate controlled reconciliation + idempotent refund!
        logger.warn({ orderId: order.id }, "Late payment succeeded but stock unavailable; initiating refund");
        if (attempt) {
          await tx.paymentAttempt.update({
            where: { id: attempt.id },
            data: {
              status: "REFUNDED",
              providerPaymentId: input.providerPaymentId ?? attempt.providerPaymentId,
            },
          });
          await tx.refundRecord.create({
            data: {
              orderId: order.id,
              paymentAttemptId: attempt.id,
              provider: input.provider,
              providerRefundId: `reconcile_ref_${crypto.randomUUID()}`,
              amountPaise: order.totalPaise,
              status: "SUCCEEDED",
              reason: "Late payment after reservation expiry; inventory unavailable",
              idempotencyKey: `late-pay-refund-${order.id}`,
            },
          });
        }
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: "CANCELLED",
            paymentStatus: "REFUNDED",
            cancelledAt: new Date(),
          },
        });
        await tx.sellerOrderGroup.updateMany({
          where: { orderId: order.id },
          data: { status: "CANCELLED" },
        });
        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: order.status,
            toStatus: "CANCELLED",
            note: "Late payment reconciled with automatic refund because stock expired",
          },
        });
        return { deduplicated: false, status: "LATE_PAYMENT_REFUNDED" };
      }
    }

    // 4. Commit reservations and confirm order
    await commitReservationsForOrder(tx, order.id, order.customerId);

    if (attempt) {
      await tx.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          status: "SUCCEEDED",
          providerPaymentId: input.providerPaymentId ?? `pay_${crypto.randomUUID()}`,
        },
      });
    }

    await tx.order.update({
      where: { id: order.id },
      data: {
        status: "CONFIRMED",
        paymentStatus: "SUCCEEDED",
        confirmedAt: new Date(),
      },
    });

    await tx.sellerOrderGroup.updateMany({
      where: { orderId: order.id },
      data: { status: "CONFIRMED" },
    });

    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: "CONFIRMED",
        note: "Payment verified and inventory committed",
      },
    });

    // Record commission entries for each seller group
    for (const group of order.sellerGroups) {
      const commissionPaise = Math.floor((group.totalPaise * group.commissionBps + 5000) / 10000);
      const netProceedsPaise = Math.max(0, group.totalPaise - commissionPaise);
      await tx.commissionEntry.upsert({
        where: { sellerOrderGroupId: group.id },
        create: {
          sellerId: group.sellerId,
          sellerOrderGroupId: group.id,
          grossPaise: group.subtotalPaise,
          discountPaise: group.discountPaise,
          commissionBps: group.commissionBps,
          commissionPaise,
          netProceedsPaise,
        },
        update: {},
      });
    }

    // Record PURCHASE activity signals for Phase 2 recommendations
    for (const item of order.items) {
      await tx.userActivitySignal.create({
        data: {
          userId: order.customerId,
          productId: item.productId,
          signalType: "PURCHASE",
        },
      });
    }

    await enqueueOutboxEvent(
      "ORDER_PAID",
      "Order",
      order.id,
      { orderId: order.id, orderNumber: order.orderNumber, totalPaise: order.totalPaise },
      tx
    );

    await enqueueOutboxEvent(
      "EMAIL_ORDER_CONFIRMED",
      "Order",
      order.id,
      {
        email: order.customer.email,
        customerName: order.customer.fullName,
        orderNumber: order.orderNumber,
        totalPaise: order.totalPaise,
        confirmedAt: new Date().toISOString(),
      },
      tx
    );

    await recordAuditLog(
      {
        actorId: order.customerId,
        actorRole: "CUSTOMER",
        action: "PAYMENT_CONFIRMED",
        entityType: "Order",
        entityId: order.id,
        metadata: { provider: input.provider, providerEventId: input.providerEventId },
      },
      tx
    );

    return { deduplicated: false, status: "CONFIRMED" };
  });
}
