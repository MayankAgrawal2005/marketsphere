import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendSuccess } from "../../lib/response.js";
import { createCheckoutOrder } from "./checkout.service.js";

export const checkoutRouter = Router();

const checkoutSchema = z.object({
  addressId: z.string().min(1),
  couponCode: z.string().max(32).optional(),
  idempotencyKey: z.string().max(100).optional(),
});

checkoutRouter.post(
  "/",
  requireAuth,
  requireRoles("CUSTOMER"),
  validateBody(checkoutSchema),
  async (req, res, next) => {
  try {
    const order = await createCheckoutOrder({
      userId: req.user!.id,
      addressId: req.body.addressId,
      couponCode: req.body.couponCode,
      idempotencyKey: req.body.idempotencyKey,
      requestId: req.requestId,
    });
    sendSuccess(req, res, { order }, 201);
  } catch (err) {
    next(err);
  }
});
