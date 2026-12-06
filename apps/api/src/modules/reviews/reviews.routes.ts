import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendSuccess } from "../../lib/response.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { invalidateCachePrefix } from "../../lib/redis.js";

export const reviewsRouter = Router();

const createReviewSchema = z.object({
  orderItemId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  title: z.string().max(120).trim().optional(),
  comment: z.string().min(5).max(1500).trim(),
});

async function recalculateProductRating(productId: string) {
  const agg = await prisma.review.aggregate({
    where: { productId, status: "APPROVED" },
    _avg: { rating: true },
    _count: { rating: true },
  });
  await prisma.product.update({
    where: { id: productId },
    data: {
      avgRating: Number((agg._avg.rating ?? 0).toFixed(2)),
      reviewCount: agg._count.rating,
    },
  });
}

reviewsRouter.get("/my", requireAuth, async (req, res, next) => {
  try {
    const reviews = await prisma.review.findMany({
      where: { customerId: req.user!.id },
      orderBy: { createdAt: "desc" },
      include: {
        product: { select: { id: true, name: true, slug: true } },
      },
    });
    sendSuccess(req, res, { reviews });
  } catch (err) {
    next(err);
  }
});

reviewsRouter.get("/seller", requireAuth, requireRoles("SELLER"), async (req, res, next) => {
  try {
    const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
    if (!seller) throw new ForbiddenError();
    const reviews = await prisma.review.findMany({
      where: { product: { sellerId: seller.id } },
      orderBy: { createdAt: "desc" },
      include: {
        product: { select: { id: true, name: true, slug: true } },
        customer: { select: { id: true, fullName: true } },
      },
    });
    sendSuccess(req, res, { reviews });
  } catch (err) {
    next(err);
  }
});

reviewsRouter.post("/", requireAuth, requireRoles("CUSTOMER"), validateBody(createReviewSchema), async (req, res, next) => {
  try {
    const orderItem = await prisma.orderItem.findUnique({
      where: { id: req.body.orderItemId },
      include: { order: true },
    });
    if (!orderItem) throw new NotFoundError("Order item not found.");
    if (orderItem.order.customerId !== req.user!.id) throw new ForbiddenError();
    if (orderItem.deliveredQuantity <= 0) {
      throw new ForbiddenError("Only verified customers with delivered purchases may leave a review.");
    }

    const existing = await prisma.review.findUnique({ where: { orderItemId: orderItem.id } });
    if (existing) {
      throw new ConflictError("You have already reviewed this purchase.");
    }

    const review = await prisma.review.create({
      data: {
        productId: orderItem.productId,
        orderItemId: orderItem.id,
        customerId: req.user!.id,
        rating: req.body.rating,
        title: req.body.title,
        comment: req.body.comment,
        status: "APPROVED",
      },
    });

    await recalculateProductRating(orderItem.productId);
    await invalidateCachePrefix("catalog:");
    sendSuccess(req, res, { review }, 201);
  } catch (err) {
    next(err);
  }
});

reviewsRouter.patch(
  "/:id",
  requireAuth,
  requireRoles("CUSTOMER"),
  validateBody(
    z.object({
      rating: z.number().int().min(1).max(5).optional(),
      title: z.string().max(120).trim().optional(),
      comment: z.string().min(5).max(1500).trim().optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const existing = await prisma.review.findUnique({ where: { id: String(req.params.id) } });
      if (!existing) throw new NotFoundError("Review not found.");
      if (existing.customerId !== req.user!.id) throw new ForbiddenError();

      const updated = await prisma.review.update({
        where: { id: existing.id },
        data: req.body,
      });
      await recalculateProductRating(existing.productId);
      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { review: updated });
    } catch (err) {
      next(err);
    }
  }
);

reviewsRouter.patch(
  "/:id/moderate",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  validateBody(z.object({ status: z.enum(["APPROVED", "REJECTED"]) })),
  async (req, res, next) => {
    try {
      const existing = await prisma.review.findUnique({ where: { id: String(req.params.id) } });
      if (!existing) throw new NotFoundError("Review not found.");
      const updated = await prisma.review.update({
        where: { id: existing.id },
        data: { status: req.body.status },
      });
      await recalculateProductRating(existing.productId);
      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { review: updated });
    } catch (err) {
      next(err);
    }
  }
);
