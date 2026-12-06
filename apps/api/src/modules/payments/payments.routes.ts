import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import Stripe from "stripe";
import { getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendPaginated, sendSuccess } from "../../lib/response.js";
import { BadRequestError, ForbiddenError, NotFoundError, UnauthorizedError } from "../../lib/errors.js";
import {
  createPaymentSession,
  processVerifiedPaymentWebhook,
  signSimulatorWebhook,
  verifySimulatorWebhook,
} from "./payments.service.js";

export const paymentsRouter = Router();

// Create payment session for an order
paymentsRouter.post(
  "/sessions",
  requireAuth,
  requireRoles("CUSTOMER"),
  validateBody(
    z.object({
      orderId: z.string().min(1),
      idempotencyKey: z.string().max(100).optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const session = await createPaymentSession(
        req.body.orderId,
        req.user!.id,
        req.body.idempotencyKey
      );
      sendSuccess(req, res, { session }, 201);
    } catch (err) {
      next(err);
    }
  }
);

// Authenticated Sandbox Simulator action (exercises real signed webhook + state transitions)
paymentsRouter.post(
  "/simulator/complete",
  requireAuth,
  requireRoles("CUSTOMER"),
  validateBody(
    z.object({
      orderId: z.string().min(1),
      providerSessionId: z.string().min(1),
      outcome: z.enum(["SUCCEEDED", "FAILED", "CANCELLED"]),
    })
  ),
  async (req, res, next) => {
    try {
      const order = await prisma.order.findUnique({ where: { id: req.body.orderId } });
      if (!order) throw new NotFoundError("Order not found.");
      if (order.customerId !== req.user!.id && req.user!.role !== "MARKETPLACE_ADMIN") {
        throw new ForbiddenError();
      }

      const eventType =
        req.body.outcome === "SUCCEEDED"
          ? "payment.succeeded"
          : req.body.outcome === "FAILED"
          ? "payment.failed"
          : "payment.cancelled";

      const eventPayload = {
        id: `sim_evt_${crypto.randomUUID()}`,
        type: eventType,
        orderId: order.id,
        providerSessionId: req.body.providerSessionId,
        providerPaymentId: `sim_pay_${crypto.randomUUID()}`,
        amountPaise: order.totalPaise,
        currency: order.currency,
      };

      const raw = JSON.stringify(eventPayload);
      const signature = signSimulatorWebhook(raw, getEnv().JWT_ACCESS_SECRET);
      if (!verifySimulatorWebhook(raw, signature)) {
        throw new UnauthorizedError("Invalid webhook signature.");
      }

      const result = await processVerifiedPaymentWebhook({
        provider: "local_simulator",
        providerEventId: eventPayload.id,
        eventType,
        orderId: order.id,
        providerSessionId: eventPayload.providerSessionId,
        providerPaymentId: eventPayload.providerPaymentId,
        amountPaise: order.totalPaise,
        currency: order.currency,
        rawPayload: eventPayload,
      });

      sendSuccess(req, res, { result, isSimulated: true });
    } catch (err) {
      next(err);
    }
  }
);

// Simulator webhook endpoint (raw body HMAC verification)
paymentsRouter.post("/webhooks/simulator", async (req, res, next) => {
  try {
    const raw = req.rawBody ? req.rawBody.toString("utf8") : JSON.stringify(req.body);
    const sig = req.header("x-marketsphere-signature");
    if (!verifySimulatorWebhook(raw, sig)) {
      throw new UnauthorizedError("Invalid webhook signature.", "INVALID_WEBHOOK_SIGNATURE");
    }

    const body = req.body as {
      id: string;
      type: "payment.succeeded" | "payment.failed" | "payment.cancelled";
      orderId: string;
      providerSessionId?: string;
      providerPaymentId?: string;
      amountPaise: number;
      currency: string;
    };

    const result = await processVerifiedPaymentWebhook({
      provider: "local_simulator",
      providerEventId: body.id,
      eventType: body.type,
      orderId: body.orderId,
      providerSessionId: body.providerSessionId,
      providerPaymentId: body.providerPaymentId,
      amountPaise: body.amountPaise,
      currency: body.currency,
      rawPayload: body,
    });

    sendSuccess(req, res, result);
  } catch (err) {
    next(err);
  }
});

// Stripe Sandbox webhook endpoint (raw body signature verification)
paymentsRouter.post("/webhooks/stripe", async (req, res, next) => {
  try {
    const env = getEnv();
    if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET) {
      throw new BadRequestError("Stripe sandbox webhook is not configured.");
    }
    const sig = req.header("stripe-signature");
    if (!sig || !req.rawBody) {
      throw new UnauthorizedError("Missing Stripe signature.", "INVALID_WEBHOOK_SIGNATURE");
    }

    const stripe = new Stripe(env.STRIPE_SECRET_KEY);
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(req.rawBody, sig, env.STRIPE_WEBHOOK_SECRET);
    } catch {
      throw new UnauthorizedError("Invalid Stripe webhook signature.", "INVALID_WEBHOOK_SIGNATURE");
    }

    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.expired"
    ) {
      const session = event.data.object as Stripe.Checkout.Session;
      const orderId = session.metadata?.orderId;
      if (orderId) {
        await processVerifiedPaymentWebhook({
          provider: "stripe_sandbox",
          providerEventId: event.id,
          eventType:
            event.type === "checkout.session.completed" ? "payment.succeeded" : "payment.cancelled",
          orderId,
          providerSessionId: session.id,
          providerPaymentId:
            typeof session.payment_intent === "string" ? session.payment_intent : undefined,
          amountPaise: session.amount_total ?? 0,
          currency: (session.currency ?? "inr").toUpperCase(),
          rawPayload: event,
        });
      }
    }

    sendSuccess(req, res, { received: true });
  } catch (err) {
    next(err);
  }
});

// Razorpay Test Mode: Verify checkout callback signature + fetch authoritative payment from Razorpay API
paymentsRouter.post(
  "/razorpay/verify",
  requireAuth,
  requireRoles("CUSTOMER"),
  validateBody(
    z.object({
      orderId: z.string().min(1),
      razorpayOrderId: z.string().min(1),
      razorpayPaymentId: z.string().min(1),
      razorpaySignature: z.string().min(1),
    })
  ),
  async (req, res, next) => {
    try {
      const env = getEnv();
      if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
        throw new BadRequestError("Razorpay test credentials are not configured.");
      }

      const order = await prisma.order.findUnique({ where: { id: req.body.orderId } });
      if (!order) throw new NotFoundError("Order not found.");
      if (order.customerId !== req.user!.id && req.user!.role !== "MARKETPLACE_ADMIN") {
        throw new ForbiddenError();
      }

      const expectedSig = crypto
        .createHmac("sha256", env.RAZORPAY_KEY_SECRET)
        .update(`${req.body.razorpayOrderId}|${req.body.razorpayPaymentId}`)
        .digest("hex");

      if (
        req.body.razorpaySignature.length !== expectedSig.length ||
        !crypto.timingSafeEqual(Buffer.from(req.body.razorpaySignature), Buffer.from(expectedSig))
      ) {
        throw new UnauthorizedError("Invalid Razorpay payment signature.", "INVALID_PAYMENT_SIGNATURE");
      }

      // Authoritative server-side verification against Razorpay API
      const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString("base64");
      const rzpRes = await fetch(`https://api.razorpay.com/v1/payments/${req.body.razorpayPaymentId}`, {
        headers: { Authorization: `Basic ${auth}` },
        signal: AbortSignal.timeout(10_000),
      });
      const rzpPayment = (await rzpRes.json().catch(() => null)) as {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
      } | null;

      if (!rzpRes.ok || !rzpPayment) {
        throw new BadRequestError("Your payment is being verified. Please check order status shortly.");
      }

      if (
        rzpPayment.order_id !== req.body.razorpayOrderId ||
        rzpPayment.amount !== order.totalPaise ||
        (rzpPayment.currency ?? "").toUpperCase() !== order.currency ||
        rzpPayment.status !== "captured"
      ) {
        throw new BadRequestError("Payment could not be verified as captured.", "PAYMENT_NOT_CAPTURED");
      }

      const result = await processVerifiedPaymentWebhook({
        provider: "razorpay_test",
        providerEventId: `rzp_cb_${req.body.razorpayPaymentId}`,
        eventType: "payment.succeeded",
        orderId: order.id,
        providerSessionId: req.body.razorpayOrderId,
        providerPaymentId: req.body.razorpayPaymentId,
        amountPaise: rzpPayment.amount,
        currency: rzpPayment.currency ?? "INR",
        rawPayload: rzpPayment,
      });

      sendSuccess(req, res, { result });
    } catch (err) {
      next(err);
    }
  }
);

// Razorpay Test Mode: Separate MarketSphere webhook endpoint with raw-body HMAC verification
paymentsRouter.post("/webhooks/razorpay", async (req, res, next) => {
  try {
    const env = getEnv();
    if (!env.RAZORPAY_WEBHOOK_SECRET) {
      throw new BadRequestError("Razorpay webhook secret is not configured.");
    }
    const sig = req.header("x-razorpay-signature");
    if (!sig || !req.rawBody) {
      throw new UnauthorizedError("Missing Razorpay webhook signature.", "INVALID_WEBHOOK_SIGNATURE");
    }

    const expected = crypto
      .createHmac("sha256", env.RAZORPAY_WEBHOOK_SECRET)
      .update(req.rawBody)
      .digest("hex");

    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
      throw new UnauthorizedError("Invalid Razorpay webhook signature.", "INVALID_WEBHOOK_SIGNATURE");
    }

    const body = req.body as {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            amount?: number;
            currency?: string;
            notes?: Record<string, string>;
          };
        };
      };
    };

    const entity = body.payload?.payment?.entity;
    // Ensure incoming event belongs to MarketSphere when sharing Razorpay credentials
    if (!entity || entity.notes?.app !== "marketsphere" || !entity.notes?.orderId) {
      sendSuccess(req, res, { ignored: true });
      return;
    }

    const eventId = req.header("x-razorpay-event-id") ?? `rzp_wh_${entity.id}_${body.event}`;
    if (body.event === "payment.captured" || body.event === "payment.failed") {
      await processVerifiedPaymentWebhook({
        provider: "razorpay_test",
        providerEventId: eventId,
        eventType: body.event === "payment.captured" ? "payment.succeeded" : "payment.failed",
        orderId: entity.notes.orderId,
        providerSessionId: entity.order_id,
        providerPaymentId: entity.id,
        amountPaise: entity.amount ?? 0,
        currency: (entity.currency ?? "INR").toUpperCase(),
        rawPayload: body,
      });
    }

    sendSuccess(req, res, { received: true });
  } catch (err) {
    next(err);
  }
});

// Admin: List payment attempts
paymentsRouter.get(
  "/admin/list",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN", "SUPPORT_AGENT"),
  async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
      const [items, total] = await Promise.all([
        prisma.paymentAttempt.findMany({
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { createdAt: "desc" },
          include: {
            order: { select: { id: true, orderNumber: true, status: true, customerId: true } },
          },
        }),
        prisma.paymentAttempt.count(),
      ]);
      sendPaginated(req, res, items, page, limit, total);
    } catch (err) {
      next(err);
    }
  }
);
