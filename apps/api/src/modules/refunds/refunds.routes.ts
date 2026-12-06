import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import Stripe from "stripe";
import { getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendSuccess } from "../../lib/response.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../lib/errors.js";
import { recordAuditLog } from "../../lib/audit.js";
import { enqueueOutboxEvent } from "../../lib/outbox.js";

export const refundsRouter = Router();

const createRefundSchema = z.object({
  orderId: z.string().min(1),
  returnRequestId: z.string().optional(),
  amountPaise: z.number().int().positive(),
  reason: z.string().min(3).max(300).trim(),
  idempotencyKey: z.string().min(4).max(100),
});

// Initiate idempotent refund (prevents exceeding captured payment or duplicating)
refundsRouter.post(
  "/",
  requireAuth,
  requireRoles("SUPPORT_AGENT", "MARKETPLACE_ADMIN"),
  validateBody(createRefundSchema),
  async (req, res, next) => {
    try {
      const existing = await prisma.refundRecord.findUnique({
        where: { idempotencyKey: req.body.idempotencyKey },
      });
      if (existing) {
        sendSuccess(req, res, { refund: existing });
        return;
      }

      const order = await prisma.order.findUnique({
        where: { id: req.body.orderId },
        include: {
          customer: { select: { email: true, fullName: true } },
          paymentAttempts: { where: { status: "SUCCEEDED" }, orderBy: { createdAt: "desc" } },
          refunds: { where: { status: "SUCCEEDED" } },
          sellerGroups: true,
        },
      });
      if (!order) throw new NotFoundError("Order not found.");

      const capturedAttempt = order.paymentAttempts[0];
      if (!capturedAttempt) {
        throw new BadRequestError("No captured payment found for this order.");
      }

      const alreadyRefunded = order.refunds.reduce((s, r) => s + r.amountPaise, 0);
      if (alreadyRefunded + req.body.amountPaise > capturedAttempt.amountPaise) {
        throw new ConflictError(
          "Total refunds cannot exceed the captured payment amount.",
          "REFUND_EXCEEDS_PAYMENT"
        );
      }

      const env = getEnv();
      let providerRefundId = `sim_ref_${crypto.randomUUID()}`;
      if (
        capturedAttempt.provider === "razorpay_test" &&
        env.RAZORPAY_KEY_ID &&
        env.RAZORPAY_KEY_SECRET &&
        capturedAttempt.providerPaymentId
      ) {
        const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString("base64");
        const rzpRefRes = await fetch(
          `https://api.razorpay.com/v1/payments/${capturedAttempt.providerPaymentId}/refund`,
          {
            method: "POST",
            headers: {
              Authorization: `Basic ${auth}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              amount: req.body.amountPaise,
              notes: { idempotencyKey: req.body.idempotencyKey, app: "marketsphere" },
            }),
            signal: AbortSignal.timeout(10_000),
          }
        );
        const rzpRefJson = (await rzpRefRes.json().catch(() => null)) as { id?: string; error?: { description?: string } } | null;
        if (!rzpRefRes.ok || !rzpRefJson?.id) {
          throw new BadRequestError(
            rzpRefJson?.error?.description ?? "Razorpay test refund failed.",
            "RAZORPAY_REFUND_FAILED"
          );
        }
        providerRefundId = rzpRefJson.id;
      } else if (
        capturedAttempt.provider === "stripe_sandbox" &&
        env.STRIPE_SECRET_KEY &&
        capturedAttempt.providerPaymentId
      ) {
        const stripe = new Stripe(env.STRIPE_SECRET_KEY);
        const stripeRefund = await stripe.refunds.create(
          {
            payment_intent: capturedAttempt.providerPaymentId,
            amount: req.body.amountPaise,
          },
          { idempotencyKey: req.body.idempotencyKey }
        );
        providerRefundId = stripeRefund.id;
      }

      const refund = await prisma.$transaction(async (tx) => {
        const created = await tx.refundRecord.create({
          data: {
            orderId: order.id,
            paymentAttemptId: capturedAttempt.id,
            returnRequestId: req.body.returnRequestId ?? null,
            provider: capturedAttempt.provider,
            providerRefundId,
            amountPaise: req.body.amountPaise,
            status: "SUCCEEDED",
            reason: req.body.reason,
            idempotencyKey: req.body.idempotencyKey,
            initiatedById: req.user!.id,
          },
        });

        const newTotalRefunded = alreadyRefunded + req.body.amountPaise;
        await tx.order.update({
          where: { id: order.id },
          data: {
            paymentStatus:
              newTotalRefunded >= capturedAttempt.amountPaise ? "REFUNDED" : "PARTIALLY_REFUNDED",
          },
        });

        if (req.body.returnRequestId) {
          await tx.returnRequest.update({
            where: { id: req.body.returnRequestId },
            data: { status: "COMPLETED" },
          });
        }

        // Adjust seller commission proportionally for refunded amount
        if (order.sellerGroups.length > 0 && order.totalPaise > 0) {
          for (const sg of order.sellerGroups) {
            const share = Math.floor((req.body.amountPaise * sg.totalPaise) / order.totalPaise);
            const commissionAdj = Math.floor((share * sg.commissionBps + 5000) / 10000);
            const netAdj = Math.max(0, share - commissionAdj);
            await tx.commissionEntry.updateMany({
              where: { sellerOrderGroupId: sg.id },
              data: {
                refundAdjustPaise: { increment: share },
                netProceedsPaise: { decrement: netAdj },
              },
            });
          }
        }

        await recordAuditLog(
          {
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: "REFUND_SUCCEEDED",
            entityType: "RefundRecord",
            entityId: created.id,
            metadata: { orderId: order.id, amountPaise: req.body.amountPaise },
            requestId: req.requestId,
          },
          tx
        );

        await enqueueOutboxEvent(
          "EMAIL_REFUND_CONFIRMED",
          "RefundRecord",
          created.id,
          {
            email: order.customer.email,
            customerName: order.customer.fullName,
            orderNumber: order.orderNumber,
            amountPaise: req.body.amountPaise,
            reason: req.body.reason,
          },
          tx
        );

        return created;
      });

      sendSuccess(req, res, { refund }, 201);
    } catch (err) {
      next(err);
    }
  }
);
