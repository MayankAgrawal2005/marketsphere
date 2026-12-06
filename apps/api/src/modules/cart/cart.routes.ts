import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { optionalAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendSuccess } from "../../lib/response.js";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { calculatePricingAuthoritative } from "../promotions/pricing.engine.js";
import { validatePromotionForUser } from "../promotions/promotions.routes.js";

export const cartRouter = Router();

const addItemSchema = z.object({
  variantId: z.string().min(1),
  quantity: z.number().int().min(1).max(20),
});

const updateItemSchema = z.object({
  quantity: z.number().int().min(0).max(20),
});

async function resolveOrCreateCart(userId: string | undefined, guestToken: string | undefined) {
  if (userId) {
    return prisma.cart.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
  }
  const token = guestToken && guestToken.length >= 8 ? guestToken : crypto.randomUUID();
  return prisma.cart.upsert({
    where: { guestToken: token },
    create: { guestToken: token },
    update: {},
  });
}

async function buildCartResponse(cartId: string, userId?: string, couponCode?: string) {
  const cart = await prisma.cart.findUnique({
    where: { id: cartId },
    include: {
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          variant: {
            include: {
              product: {
                include: {
                  seller: { select: { id: true, storeName: true, slug: true, status: true } },
                  images: { orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }], take: 1 },
                },
              },
              inventoryBalances: {
                select: { onHandQty: true, reservedQty: true, committedQty: true },
              },
            },
          },
        },
      },
    },
  });

  if (!cart) throw new NotFoundError("Cart not found.");

  const items = cart.items.map((item) => {
    const availableQty = item.variant.inventoryBalances.reduce(
      (s, b) => s + Math.max(0, b.onHandQty - b.reservedQty - b.committedQty),
      0
    );
    const isPurchasable =
      item.variant.isActive &&
      !item.variant.deletedAt &&
      item.variant.product.status === "ACTIVE" &&
      !item.variant.product.deletedAt &&
      item.variant.product.seller.status === "APPROVED";

    return {
      id: item.id,
      variantId: item.variantId,
      quantity: item.quantity,
      availableQty,
      isPurchasable,
      sku: item.variant.sku,
      variantTitle: item.variant.title,
      unitPricePaise: item.variant.pricePaise,
      productId: item.variant.product.id,
      productName: item.variant.product.name,
      productSlug: item.variant.product.slug,
      categoryId: item.variant.product.categoryId,
      seller: item.variant.product.seller,
      imageUrl: item.variant.product.images[0]?.publicUrl ?? null,
    };
  });

  let promo = null;
  let couponError: string | null = null;
  if (couponCode && userId) {
    try {
      promo = await validatePromotionForUser(couponCode, userId);
    } catch (err) {
      couponError = err instanceof Error ? err.message : "This coupon is no longer valid.";
    }
  }

  let pricing;
  try {
    pricing = await calculatePricingAuthoritative(
      items.map((i) => ({
        variantId: i.variantId,
        productId: i.productId,
        sellerId: i.seller.id,
        categoryId: i.categoryId,
        unitPricePaise: i.unitPricePaise,
        quantity: i.quantity,
      })),
      promo
        ? {
            id: promo.id,
            code: promo.code,
            type: promo.type,
            value: promo.value,
            minOrderPaise: promo.minOrderPaise,
            maxDiscountPaise: promo.maxDiscountPaise,
            sellerId: promo.sellerId,
            categoryId: promo.categoryId,
          }
        : null
    );
  } catch (err) {
    couponError = err instanceof Error ? err.message : "Coupon not applicable.";
    pricing = await calculatePricingAuthoritative(
      items.map((i) => ({
        variantId: i.variantId,
        productId: i.productId,
        sellerId: i.seller.id,
        categoryId: i.categoryId,
        unitPricePaise: i.unitPricePaise,
        quantity: i.quantity,
      })),
      null
    );
  }

  return {
    cartId: cart.id,
    guestToken: cart.guestToken,
    items,
    pricing,
    couponError,
  };
}

cartRouter.get("/", optionalAuth, async (req, res, next) => {
  try {
    const guestToken = req.header("x-guest-cart-token") ?? undefined;
    const couponCode = typeof req.query.coupon === "string" ? req.query.coupon : undefined;
    const cart = await resolveOrCreateCart(req.user?.id, guestToken);
    const data = await buildCartResponse(cart.id, req.user?.id, couponCode);
    sendSuccess(req, res, data);
  } catch (err) {
    next(err);
  }
});

cartRouter.post("/items", optionalAuth, validateBody(addItemSchema), async (req, res, next) => {
  try {
    if (req.user && req.user.role !== "CUSTOMER") {
      throw new ForbiddenError("Only customer accounts can add items to a cart.");
    }
    const guestToken = req.header("x-guest-cart-token") ?? undefined;
    const variant = await prisma.productVariant.findUnique({
      where: { id: req.body.variantId },
      include: {
        product: { include: { seller: true } },
        inventoryBalances: true,
      },
    });
    if (
      !variant ||
      !variant.isActive ||
      variant.deletedAt ||
      variant.product.status !== "ACTIVE" ||
      variant.product.seller.status !== "APPROVED"
    ) {
      throw new NotFoundError("This product variant is unavailable.");
    }

    const available = variant.inventoryBalances.reduce(
      (s, b) => s + Math.max(0, b.onHandQty - b.reservedQty - b.committedQty),
      0
    );
    if (available <= 0) {
      throw new BadRequestError("This item is currently out of stock.", "OUT_OF_STOCK");
    }

    const cart = await resolveOrCreateCart(req.user?.id, guestToken);
    const existing = await prisma.cartItem.findUnique({
      where: { cartId_variantId: { cartId: cart.id, variantId: variant.id } },
    });

    const targetQty = (existing?.quantity ?? 0) + req.body.quantity;
    if (targetQty > available) {
      throw new BadRequestError(`Only ${available} items are available.`, "INSUFFICIENT_STOCK");
    }

    if (existing) {
      await prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity: targetQty },
      });
    } else {
      await prisma.cartItem.create({
        data: { cartId: cart.id, variantId: variant.id, quantity: targetQty },
      });
    }

    await prisma.userActivitySignal.create({
      data: {
        userId: req.user?.id ?? null,
        sessionKey: guestToken ?? null,
        productId: variant.productId,
        signalType: "ADD_TO_CART",
      },
    });

    const data = await buildCartResponse(cart.id, req.user?.id);
    sendSuccess(req, res, data, 201);
  } catch (err) {
    next(err);
  }
});

cartRouter.patch(
  "/items/:itemId",
  optionalAuth,
  validateBody(updateItemSchema),
  async (req, res, next) => {
    try {
      if (req.user && req.user.role !== "CUSTOMER") {
        throw new ForbiddenError("Only customer accounts can modify a cart.");
      }
      const guestToken = req.header("x-guest-cart-token") ?? undefined;
      const cart = await resolveOrCreateCart(req.user?.id, guestToken);
      const item = await prisma.cartItem.findUnique({
        where: { id: String(req.params.itemId) },
        include: { variant: { include: { inventoryBalances: true } } },
      });

      if (!item || item.cartId !== cart.id) {
        throw new NotFoundError("Cart item not found.");
      }

      if (req.body.quantity === 0) {
        await prisma.cartItem.delete({ where: { id: item.id } });
      } else {
        const available = item.variant.inventoryBalances.reduce(
          (s, b) => s + Math.max(0, b.onHandQty - b.reservedQty - b.committedQty),
          0
        );
        if (req.body.quantity > available) {
          throw new BadRequestError(`Only ${available} items are available.`, "INSUFFICIENT_STOCK");
        }
        await prisma.cartItem.update({
          where: { id: item.id },
          data: { quantity: req.body.quantity },
        });
      }

      const data = await buildCartResponse(cart.id, req.user?.id);
      sendSuccess(req, res, data);
    } catch (err) {
      next(err);
    }
  }
);

cartRouter.delete("/items/:itemId", optionalAuth, async (req, res, next) => {
  try {
    if (req.user && req.user.role !== "CUSTOMER") {
      throw new ForbiddenError("Only customer accounts can modify a cart.");
    }
    const guestToken = req.header("x-guest-cart-token") ?? undefined;
    const cart = await resolveOrCreateCart(req.user?.id, guestToken);
    await prisma.cartItem.deleteMany({
      where: { id: String(req.params.itemId), cartId: cart.id },
    });
    const data = await buildCartResponse(cart.id, req.user?.id);
    sendSuccess(req, res, data);
  } catch (err) {
    next(err);
  }
});
