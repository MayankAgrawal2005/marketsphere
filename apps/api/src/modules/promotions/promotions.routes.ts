import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendSuccess } from "../../lib/response.js";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../lib/errors.js";

export const promotionsRouter = Router();

const promotionSchema = z.object({
  code: z.string().min(3).max(32).trim().toUpperCase(),
  name: z.string().min(2).max(100).trim(),
  description: z.string().max(300).trim().optional(),
  type: z.enum(["FIXED_AMOUNT", "PERCENTAGE"]),
  value: z.number().int().positive(),
  minOrderPaise: z.number().int().nonnegative().default(0),
  maxDiscountPaise: z.number().int().positive().nullable().optional(),
  startsAt: z.coerce.date(),
  expiresAt: z.coerce.date(),
  categoryId: z.string().nullable().optional(),
  productId: z.string().nullable().optional(),
  totalUsageLimit: z.number().int().positive().nullable().optional(),
  perUserLimit: z.number().int().positive().default(1),
  isActive: z.boolean().default(true),
});

// Public: List active public promotions
promotionsRouter.get("/active", async (req, res, next) => {
  try {
    const now = new Date();
    const promotions = await prisma.promotion.findMany({
      where: {
        isActive: true,
        startsAt: { lte: now },
        expiresAt: { gt: now },
      },
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        type: true,
        value: true,
        minOrderPaise: true,
        maxDiscountPaise: true,
        expiresAt: true,
        seller: { select: { id: true, storeName: true } },
      },
      orderBy: { expiresAt: "asc" },
    });
    sendSuccess(req, res, { promotions });
  } catch (err) {
    next(err);
  }
});

// Seller/Admin: List managed promotions
promotionsRouter.get(
  "/",
  requireAuth,
  requireRoles("SELLER", "MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      let where: Record<string, unknown> = {};
      if (req.user!.role === "SELLER") {
        const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
        if (!seller) throw new ForbiddenError();
        where = { sellerId: seller.id };
      }
      const promotions = await prisma.promotion.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: {
          seller: { select: { id: true, storeName: true } },
          category: { select: { id: true, name: true } },
        },
      });
      sendSuccess(req, res, { promotions });
    } catch (err) {
      next(err);
    }
  }
);

// Seller/Admin: Create promotion
promotionsRouter.post(
  "/",
  requireAuth,
  requireRoles("SELLER", "MARKETPLACE_ADMIN"),
  validateBody(promotionSchema),
  async (req, res, next) => {
    try {
      if (req.body.expiresAt <= req.body.startsAt) {
        throw new BadRequestError("Expiration date must be after start date.");
      }
      if (req.body.type === "PERCENTAGE" && req.body.value > 9000) {
        throw new BadRequestError("Percentage discount cannot exceed 90% (9000 bps).");
      }

      let sellerId: string | null = null;
      if (req.user!.role === "SELLER") {
        const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
        if (!seller || seller.status !== "APPROVED") {
          throw new ForbiddenError("Only approved sellers can create promotions.");
        }
        sellerId = seller.id;
      }

      const promotion = await prisma.promotion.create({
        data: {
          ...req.body,
          sellerId,
        },
      });
      sendSuccess(req, res, { promotion }, 201);
    } catch (err) {
      next(err);
    }
  }
);

promotionsRouter.patch(
  "/:id",
  requireAuth,
  requireRoles("SELLER", "MARKETPLACE_ADMIN"),
  validateBody(promotionSchema.partial()),
  async (req, res, next) => {
    try {
      const existing = await prisma.promotion.findUnique({ where: { id: String(req.params.id) } });
      if (!existing) throw new NotFoundError("Promotion not found.");

      if (req.user!.role === "SELLER") {
        const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
        if (!seller || existing.sellerId !== seller.id) throw new ForbiddenError();
      }

      const updated = await prisma.promotion.update({
        where: { id: existing.id },
        data: req.body,
      });
      sendSuccess(req, res, { promotion: updated });
    } catch (err) {
      next(err);
    }
  }
);

export async function validatePromotionForUser(code: string, userId: string) {
  const promo = await prisma.promotion.findUnique({
    where: { code: code.trim().toUpperCase() },
  });
  const now = new Date();
  if (!promo || !promo.isActive || promo.startsAt > now || promo.expiresAt <= now) {
    throw new BadRequestError("This coupon is no longer valid.", "COUPON_INVALID");
  }
  if (promo.totalUsageLimit !== null && promo.usedCount >= promo.totalUsageLimit) {
    throw new BadRequestError("This coupon has reached its usage limit.", "COUPON_LIMIT_REACHED");
  }
  const userClaims = await prisma.promotionClaim.count({
    where: { promotionId: promo.id, userId },
  });
  if (userClaims >= promo.perUserLimit) {
    throw new BadRequestError("You have already used this coupon.", "COUPON_USER_LIMIT");
  }
  return promo;
}
