import type { Prisma } from "@prisma/client";
import { getEnv } from "../config/env.js";
import { prisma } from "./prisma.js";
import { logger } from "./logger.js";
import { sendTransactionalEmail } from "../modules/notifications/email.service.js";
import { deleteStoredImage } from "../modules/uploads/storage.js";
import {
  buildInboundShipmentTemplate,
  buildOrderConfirmedTemplate,
  buildOrderDeliveredTemplate,
  buildPasswordResetTemplate,
  buildPaymentFailedTemplate,
  buildRefundConfirmedTemplate,
  buildReturnStatusTemplate,
  buildSellerAppliedTemplate,
  buildSellerStatusTemplate,
  buildShipmentDispatchedTemplate,
  buildStaffWelcomeTemplate,
  buildWelcomeTemplate,
} from "../modules/notifications/email.templates.js";

export async function enqueueOutboxEvent(
  eventType: string,
  aggregateType: string,
  aggregateId: string,
  payload: Prisma.InputJsonValue,
  tx?: Prisma.TransactionClient
): Promise<void> {
  const db = tx ?? prisma;
  await db.outboxEvent.create({
    data: {
      eventType,
      aggregateType,
      aggregateId,
      payload,
      status: "PENDING",
    },
  });
}

async function dispatchOutboxEmail(ev: {
  id: string;
  eventType: string;
  payload: unknown;
}): Promise<void> {
  const payload = (ev.payload ?? {}) as Record<string, unknown>;
  const env = getEnv();

  if (ev.eventType === "EMAIL_ORDER_CONFIRMED" && typeof payload.email === "string") {
    const tpl = buildOrderConfirmedTemplate({
      to: payload.email,
      customerName: String(payload.customerName ?? "Customer"),
      orderNumber: String(payload.orderNumber ?? ""),
      totalPaise: Number(payload.totalPaise ?? 0),
      confirmedAt: typeof payload.confirmedAt === "string" ? payload.confirmedAt : undefined,
    });
    const res = await sendTransactionalEmail({
      dedupeKey: `outbox:${ev.id}`,
      outboxEventId: ev.id,
      to: payload.email,
      templateName: "ORDER_CONFIRMED",
      ...tpl,
    });
    if (res.status === "FAILED") throw new Error("Email delivery failed; scheduled for retry");
    return;
  }

  if (ev.eventType === "EMAIL_PASSWORD_RESET" && typeof payload.email === "string") {
    const token = typeof payload.token === "string" ? payload.token : "";
    const resetUrl = `${env.FRONTEND_URL}/login?resetToken=${encodeURIComponent(token)}`;
    const tpl = buildPasswordResetTemplate({
      resetUrl,
      expiresAt: String(payload.expiresAt ?? new Date().toISOString()),
    });
    const res = await sendTransactionalEmail({
      dedupeKey: `outbox:${ev.id}`,
      outboxEventId: ev.id,
      to: payload.email,
      templateName: "PASSWORD_RESET",
      ...tpl,
    });
    if (res.status === "FAILED") throw new Error("Email delivery failed; scheduled for retry");
    return;
  }

  if (ev.eventType === "EMAIL_SELLER_STATUS" && typeof payload.email === "string") {
    const tpl = buildSellerStatusTemplate({
      storeName: String(payload.storeName ?? "Your Store"),
      status: String(payload.status ?? "UPDATED"),
      reason: typeof payload.reason === "string" ? payload.reason : null,
    });
    const res = await sendTransactionalEmail({
      dedupeKey: `outbox:${ev.id}`,
      outboxEventId: ev.id,
      to: payload.email,
      templateName: "SELLER_STATUS_CHANGED",
      ...tpl,
    });
    if (res.status === "FAILED") throw new Error("Email delivery failed; scheduled for retry");
    return;
  }

  if (ev.eventType === "EMAIL_RETURN_STATUS" && typeof payload.email === "string") {
    const tpl = buildReturnStatusTemplate({
      orderNumber: String(payload.orderNumber ?? ""),
      decision: String(payload.decision ?? "UPDATED"),
      reason: typeof payload.reason === "string" ? payload.reason : null,
    });
    const res = await sendTransactionalEmail({
      dedupeKey: `outbox:${ev.id}`,
      outboxEventId: ev.id,
      to: payload.email,
      templateName: "RETURN_UPDATED",
      ...tpl,
    });
    if (res.status === "FAILED") throw new Error("Email delivery failed; scheduled for retry");
    return;
  }

  if (ev.eventType === "EMAIL_CUSTOMER_WELCOME" && typeof payload.email === "string") {
    const tpl = buildWelcomeTemplate(String(payload.fullName ?? "Customer"));
    const res = await sendTransactionalEmail({
      dedupeKey: `outbox:${ev.id}`,
      outboxEventId: ev.id,
      to: payload.email,
      templateName: "CUSTOMER_WELCOME",
      ...tpl,
    });
    if (res.status === "FAILED") throw new Error("Email delivery failed; scheduled for retry");
    return;
  }

  if (ev.eventType === "EMAIL_SELLER_APPLIED" && typeof payload.email === "string") {
    const tpl = buildSellerAppliedTemplate(String(payload.storeName ?? "Your Store"));
    const res = await sendTransactionalEmail({
      dedupeKey: `outbox:${ev.id}`,
      outboxEventId: ev.id,
      to: payload.email,
      templateName: "SELLER_APPLIED",
      ...tpl,
    });
    if (res.status === "FAILED") throw new Error("Email delivery failed; scheduled for retry");
    return;
  }

  if (ev.eventType === "EMAIL_PAYMENT_FAILED" && typeof payload.email === "string") {
    const tpl = buildPaymentFailedTemplate({
      customerName: String(payload.customerName ?? "Customer"),
      orderNumber: String(payload.orderNumber ?? ""),
      totalPaise: Number(payload.totalPaise ?? 0),
    });
    const res = await sendTransactionalEmail({
      dedupeKey: `outbox:${ev.id}`,
      outboxEventId: ev.id,
      to: payload.email,
      templateName: "PAYMENT_FAILED",
      ...tpl,
    });
    if (res.status === "FAILED") throw new Error("Email delivery failed; scheduled for retry");
    return;
  }

  if (ev.eventType === "EMAIL_SHIPMENT_DISPATCHED" && typeof payload.email === "string") {
    const tpl = buildShipmentDispatchedTemplate({
      customerName: String(payload.customerName ?? "Customer"),
      orderNumber: String(payload.orderNumber ?? ""),
      trackingNumber: String(payload.trackingNumber ?? ""),
      carrier: String(payload.carrier ?? "MarketSphere"),
      providerMode: String(payload.providerMode ?? "internal"),
    });
    const res = await sendTransactionalEmail({
      dedupeKey: `outbox:${ev.id}`,
      outboxEventId: ev.id,
      to: payload.email,
      templateName: "SHIPMENT_DISPATCHED",
      ...tpl,
    });
    if (res.status === "FAILED") throw new Error("Email delivery failed; scheduled for retry");
    return;
  }

  if (ev.eventType === "EMAIL_ORDER_DELIVERED" && typeof payload.email === "string") {
    const tpl = buildOrderDeliveredTemplate({
      customerName: String(payload.customerName ?? "Customer"),
      orderNumber: String(payload.orderNumber ?? ""),
    });
    const res = await sendTransactionalEmail({
      dedupeKey: `outbox:${ev.id}`,
      outboxEventId: ev.id,
      to: payload.email,
      templateName: "ORDER_DELIVERED",
      ...tpl,
    });
    if (res.status === "FAILED") throw new Error("Email delivery failed; scheduled for retry");
    return;
  }

  if (ev.eventType === "EMAIL_REFUND_CONFIRMED" && typeof payload.email === "string") {
    const tpl = buildRefundConfirmedTemplate({
      customerName: String(payload.customerName ?? "Customer"),
      orderNumber: String(payload.orderNumber ?? ""),
      amountPaise: Number(payload.amountPaise ?? 0),
      reason: String(payload.reason ?? "Approved return"),
    });
    const res = await sendTransactionalEmail({
      dedupeKey: `outbox:${ev.id}`,
      outboxEventId: ev.id,
      to: payload.email,
      templateName: "REFUND_CONFIRMED",
      ...tpl,
    });
    if (res.status === "FAILED") throw new Error("Email delivery failed; scheduled for retry");
    return;
  }

  if (ev.eventType === "EMAIL_INBOUND_SHIPMENT_UPDATE" && typeof payload.email === "string") {
    const tpl = buildInboundShipmentTemplate({
      storeName: String(payload.storeName ?? "Seller"),
      shipmentRef: String(payload.shipmentRef ?? ""),
      status: String(payload.status ?? "UPDATED"),
      warehouseName: String(payload.warehouseName ?? "Warehouse"),
      note: typeof payload.note === "string" ? payload.note : null,
    });
    const res = await sendTransactionalEmail({
      dedupeKey: `outbox:${ev.id}`,
      outboxEventId: ev.id,
      to: payload.email,
      templateName: "INBOUND_SHIPMENT_UPDATE",
      ...tpl,
    });
    if (res.status === "FAILED") throw new Error("Email delivery failed; scheduled for retry");
    return;
  }

  if (ev.eventType === "STORAGE_DELETE_IMAGE" && typeof payload.storagePath === "string") {
    await deleteStoredImage(payload.storagePath);
    return;
  }

  if (ev.eventType === "EMAIL_STAFF_WELCOME" && typeof payload.email === "string") {
    const tpl = buildStaffWelcomeTemplate({
      fullName: String(payload.fullName ?? "Team Member"),
      role: String(payload.role ?? "STAFF"),
    });
    const res = await sendTransactionalEmail({
      dedupeKey: `outbox:${ev.id}`,
      outboxEventId: ev.id,
      to: payload.email,
      templateName: "STAFF_WELCOME",
      ...tpl,
    });
    if (res.status === "FAILED") throw new Error("Email delivery failed; scheduled for retry");
  }
}

export async function processPendingOutboxEvents(limit = 25): Promise<number> {
  const now = new Date();
  const events = await prisma.outboxEvent.findMany({
    where: {
      status: "PENDING",
      nextRetryAt: { lte: now },
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  let processed = 0;
  for (const ev of events) {
    const claimed = await prisma.outboxEvent.updateMany({
      where: { id: ev.id, status: "PENDING" },
      data: { status: "PROCESSING" },
    });
    if (claimed.count === 0) continue;

    try {
      if (ev.eventType.startsWith("EMAIL_")) {
        await dispatchOutboxEmail(ev);
      } else {
        logger.debug(
          { eventType: ev.eventType, aggregateId: ev.aggregateId },
          "Outbox event dispatched"
        );
      }
      await prisma.outboxEvent.update({
        where: { id: ev.id },
        data: { status: "PROCESSED", processedAt: new Date() },
      });
      processed += 1;
    } catch (err) {
      const nextAttempt = ev.attempts + 1;
      const backoffMs = Math.min(60_000, 1000 * Math.pow(2, nextAttempt));
      await prisma.outboxEvent.update({
        where: { id: ev.id },
        data: {
          status: nextAttempt >= 5 ? "FAILED" : "PENDING",
          attempts: nextAttempt,
          nextRetryAt: new Date(Date.now() + backoffMs),
          lastError: err instanceof Error ? err.message : String(err),
        },
      });
    }
  }

  return processed;
}
