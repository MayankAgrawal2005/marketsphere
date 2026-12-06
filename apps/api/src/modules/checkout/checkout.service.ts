import crypto from "node:crypto";
import { getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { enqueueOutboxEvent } from "../../lib/outbox.js";
import { recordAuditLog } from "../../lib/audit.js";
import { invalidateCachePrefix } from "../../lib/redis.js";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { reserveStockForOrder } from "../inventory/inventory.service.js";
import { calculatePricingAuthoritative } from "../promotions/pricing.engine.js";

export interface CheckoutInput {
  userId: string;
  addressId: string;
  couponCode?: string;
  idempotencyKey?: string;
  requestId?: string;
}

export async function createCheckoutOrder(input: CheckoutInput) {
  const env = getEnv();

  if (input.idempotencyKey) {
    const existing = await prisma.order.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: {
        sellerGroups: { include: { seller: { select: { id: true, storeName: true } }, items: true } },
        items: true,
      },
    });
    if (existing) {
      if (existing.customerId !== input.userId) {
        throw new ForbiddenError();
      }
      return existing;
    }
  }

  const address = await prisma.address.findUnique({ where: { id: input.addressId } });
  if (!address) throw new NotFoundError("Delivery address not found.");
  if (address.userId !== input.userId) throw new ForbiddenError("Invalid delivery address.");

  const cart = await prisma.cart.findUnique({
    where: { userId: input.userId },
    include: {
      items: {
        include: {
          variant: {
            include: {
              product: {
                include: { seller: true },
              },
            },
          },
        },
      },
    },
  });

  if (!cart || cart.items.length === 0) {
    throw new BadRequestError("Your cart is empty.", "EMPTY_CART");
  }

  for (const item of cart.items) {
    if (
      !item.variant.isActive ||
      item.variant.deletedAt ||
      item.variant.product.status !== "ACTIVE" ||
      item.variant.product.deletedAt ||
      item.variant.product.seller.status !== "APPROVED"
    ) {
      throw new ConflictError(
        `${item.variant.product.name} is no longer available for purchase.`,
        "PRODUCT_UNAVAILABLE"
      );
    }
  }

  const commissionSetting = await prisma.commissionSetting.findFirst();
  const defaultCommissionBps = commissionSetting?.defaultBps ?? env.DEFAULT_COMMISSION_BPS;
  const reservationMinutes = commissionSetting?.reservationMinutes ?? env.RESERVATION_EXPIRY_MINUTES;
  const reservationExpiresAt = new Date(Date.now() + reservationMinutes * 60 * 1000);

  const order = await prisma.$transaction(async (tx) => {
    let promo = null;
    if (input.couponCode) {
      const code = input.couponCode.trim().toUpperCase();
      promo = await tx.promotion.findUnique({ where: { code } });
      const now = new Date();
      if (!promo || !promo.isActive || promo.startsAt > now || promo.expiresAt <= now) {
        throw new BadRequestError("This coupon is no longer valid.", "COUPON_INVALID");
      }

      const userClaimCount = await tx.promotionClaim.count({
        where: { promotionId: promo.id, userId: input.userId },
      });
      if (userClaimCount >= promo.perUserLimit) {
        throw new BadRequestError("You have already used this coupon.", "COUPON_USER_LIMIT");
      }

      // Atomic usage-limit claim
      const claimed = await tx.$executeRaw`
        UPDATE "Promotion"
        SET "usedCount" = "usedCount" + 1, "updatedAt" = NOW()
        WHERE "id" = ${promo.id}
          AND ("totalUsageLimit" IS NULL OR "usedCount" < "totalUsageLimit")
      `;
      if (claimed === 0) {
        throw new BadRequestError("This coupon has reached its usage limit.", "COUPON_LIMIT_REACHED");
      }
    }

    const pricing = await calculatePricingAuthoritative(
      cart.items.map((item) => ({
        variantId: item.variantId,
        productId: item.variant.productId,
        sellerId: item.variant.product.sellerId,
        categoryId: item.variant.product.categoryId,
        unitPricePaise: item.variant.pricePaise,
        quantity: item.quantity,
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

    const orderNumber = `MS-${Date.now().toString().slice(-6)}-${crypto
      .randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const createdOrder = await tx.order.create({
      data: {
        orderNumber,
        customerId: input.userId,
        status: "PENDING_PAYMENT",
        paymentStatus: "PENDING",
        currency: "INR",
        subtotalPaise: pricing.subtotalPaise,
        discountPaise: pricing.discountPaise,
        shippingPaise: pricing.shippingPaise,
        totalPaise: pricing.totalPaise,
        promotionId: pricing.appliedPromotionId,
        promotionCode: pricing.appliedPromotionCode,
        shippingAddressSnapshot: {
          fullName: address.fullName,
          phone: address.phone,
          line1: address.line1,
          line2: address.line2,
          city: address.city,
          state: address.state,
          postalCode: address.postalCode,
          country: address.country,
        },
        idempotencyKey: input.idempotencyKey ?? null,
        reservationExpiresAt,
      },
    });

    if (promo) {
      await tx.promotionClaim.create({
        data: {
          promotionId: promo.id,
          userId: input.userId,
          orderId: createdOrder.id,
          discountPaise: pricing.discountPaise,
        },
      });
    }

    // Group lines by seller
    const linesBySeller = new Map<string, typeof cart.items>();
    for (const item of cart.items) {
      const sId = item.variant.product.sellerId;
      const group = linesBySeller.get(sId) ?? [];
      group.push(item);
      linesBySeller.set(sId, group);
    }

    for (const [sellerId, sellerItems] of linesBySeller.entries()) {
      const seller = sellerItems[0]!.variant.product.seller;
      const commissionBps = seller.commissionBps ?? defaultCommissionBps;

      const pricedSellerLines = sellerItems.map((si) => {
        const priced = pricing.lines.find((pl) => pl.variantId === si.variantId)!;
        return { si, priced };
      });

      const groupSubtotal = pricedSellerLines.reduce(
        (s, x) => s + x.priced.lineSubtotalPaise,
        0
      );
      const groupDiscount = pricedSellerLines.reduce(
        (s, x) => s + x.priced.allocatedDiscountPaise,
        0
      );
      const groupTotal = Math.max(0, groupSubtotal - groupDiscount);

      const sellerGroup = await tx.sellerOrderGroup.create({
        data: {
          orderId: createdOrder.id,
          sellerId,
          status: "PENDING_PAYMENT",
          subtotalPaise: groupSubtotal,
          discountPaise: groupDiscount,
          totalPaise: groupTotal,
          commissionBps,
        },
      });

      for (const { si, priced } of pricedSellerLines) {
        await tx.orderItem.create({
          data: {
            orderId: createdOrder.id,
            sellerOrderGroupId: sellerGroup.id,
            variantId: si.variantId,
            productId: si.variant.productId,
            productNameSnapshot: si.variant.product.name,
            variantTitleSnapshot: si.variant.title,
            skuSnapshot: si.variant.sku,
            unitPricePaise: si.variant.pricePaise,
            quantity: si.quantity,
            allocatedDiscountPaise: priced.allocatedDiscountPaise,
            lineTotalPaise: priced.lineTotalPaise,
            commissionBps,
          },
        });
      }
    }

    // Atomic inventory reservation (rolls back entire order if any item is short)
    await reserveStockForOrder(
      tx,
      createdOrder.id,
      cart.items.map((item) => ({
        variantId: item.variantId,
        quantity: item.quantity,
        productName: item.variant.product.name,
      })),
      reservationExpiresAt,
      input.userId
    );

    await tx.orderStatusHistory.create({
      data: {
        orderId: createdOrder.id,
        fromStatus: null,
        toStatus: "PENDING_PAYMENT",
        note: "Order created with inventory reservation",
        actorId: input.userId,
      },
    });

    // Clear cart items
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });

    await enqueueOutboxEvent(
      "ORDER_CREATED",
      "Order",
      createdOrder.id,
      { orderId: createdOrder.id, orderNumber: createdOrder.orderNumber, totalPaise: createdOrder.totalPaise },
      tx
    );

    await recordAuditLog(
      {
        actorId: input.userId,
        actorRole: "CUSTOMER",
        action: "ORDER_CREATED",
        entityType: "Order",
        entityId: createdOrder.id,
        requestId: input.requestId,
      },
      tx
    );

    return tx.order.findUniqueOrThrow({
      where: { id: createdOrder.id },
      include: {
        sellerGroups: {
          include: {
            seller: { select: { id: true, storeName: true } },
            items: true,
          },
        },
        items: true,
      },
    });
  });

  await invalidateCachePrefix("catalog:");
  return order;
}
