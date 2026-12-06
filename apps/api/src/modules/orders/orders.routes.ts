import { Router } from "express";
import { z } from "zod";
import { canTransitionOrderStatus, type OrderStatus } from "@marketsphere/shared";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendPaginated, sendSuccess } from "../../lib/response.js";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { releaseReservationsForOrder } from "../inventory/inventory.service.js";
import { invalidateCachePrefix } from "../../lib/redis.js";
import { recordAuditLog } from "../../lib/audit.js";

export const ordersRouter = Router();

// Customer: My Orders
ordersRouter.get("/my", requireAuth, async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const where = { customerId: req.user!.id };

    const [items, total] = await Promise.all([
      prisma.order.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          sellerGroups: {
            include: {
              seller: { select: { id: true, storeName: true, slug: true } },
              items: {
                include: {
                  variant: {
                    select: {
                      product: {
                        select: {
                          images: {
                            orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }],
                            take: 1,
                            select: { publicUrl: true, altText: true },
                          },
                        },
                      },
                    },
                  },
                },
              },
              shipments: { include: { statusHistory: { orderBy: { createdAt: "asc" } } } },
            },
          },
          paymentAttempts: { orderBy: { createdAt: "desc" }, take: 1 },
        },
      }),
      prisma.order.count({ where }),
    ]);

    sendPaginated(req, res, items, page, limit, total);
  } catch (err) {
    next(err);
  }
});

// Seller: My Seller Order Groups
ordersRouter.get("/seller", requireAuth, requireRoles("SELLER"), async (req, res, next) => {
  try {
    const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
    if (!seller) throw new ForbiddenError();

    const groups = await prisma.sellerOrderGroup.findMany({
      where: { sellerId: seller.id },
      orderBy: { createdAt: "desc" },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            paymentStatus: true,
            shippingAddressSnapshot: true,
            createdAt: true,
          },
        },
        items: {
          include: {
            variant: {
              select: {
                product: {
                  select: {
                    images: {
                      orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }],
                      take: 1,
                      select: { publicUrl: true, altText: true },
                    },
                  },
                },
              },
            },
          },
        },
        shipments: true,
      },
      take: 100,
    });
    sendSuccess(req, res, { orderGroups: groups });
  } catch (err) {
    next(err);
  }
});

// Admin / Support: List all orders
ordersRouter.get(
  "/admin/list",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN", "SUPPORT_AGENT"),
  async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
      const status = typeof req.query.status === "string" ? req.query.status : undefined;
      const where = status ? { status: status as never } : {};

      const [items, total] = await Promise.all([
        prisma.order.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { createdAt: "desc" },
          include: {
            customer: { select: { id: true, fullName: true, email: true } },
            sellerGroups: { include: { seller: { select: { id: true, storeName: true } } } },
            paymentAttempts: { orderBy: { createdAt: "desc" }, take: 1 },
          },
        }),
        prisma.order.count({ where }),
      ]);
      sendPaginated(req, res, items, page, limit, total);
    } catch (err) {
      next(err);
    }
  }
);

// Order details (enforces customer/seller/staff authorization)
ordersRouter.get("/:id", requireAuth, async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({
      where: { id: String(req.params.id) },
      include: {
        customer: { select: { id: true, fullName: true, email: true } },
        sellerGroups: {
          include: {
            seller: { select: { id: true, storeName: true, slug: true } },
            items: {
              include: {
                variant: {
                  select: {
                    product: {
                      select: {
                        images: {
                          orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }],
                          take: 1,
                          select: { publicUrl: true, altText: true },
                        },
                      },
                    },
                  },
                },
              },
            },
            shipments: {
              include: {
                items: true,
                warehouse: { select: { id: true, code: true, name: true, city: true } },
                statusHistory: { orderBy: { createdAt: "asc" } },
              },
            },
          },
        },
        items: true,
        paymentAttempts: { orderBy: { createdAt: "desc" } },
        refunds: true,
        returnRequests: { include: { items: true } },
        statusHistory: { orderBy: { createdAt: "asc" } },
      },
    });

    if (!order) throw new NotFoundError("Order not found.");

    if (req.user!.role === "CUSTOMER" && order.customerId !== req.user!.id) {
      throw new ForbiddenError("You do not have access to this order.");
    }

    if (req.user!.role === "SELLER") {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
      const ownsGroup = seller && order.sellerGroups.some((g) => g.sellerId === seller.id);
      if (!ownsGroup) {
        throw new ForbiddenError("You do not have access to this order.");
      }
      // Scope seller view to only their own sellerOrderGroup
      const scoped = {
        ...order,
        sellerGroups: order.sellerGroups.filter((g) => g.sellerId === seller!.id),
      };
      sendSuccess(req, res, { order: scoped });
      return;
    }

    sendSuccess(req, res, { order });
  } catch (err) {
    next(err);
  }
});

// Cancel pending/unshipped order
ordersRouter.post(
  "/:id/cancel",
  requireAuth,
  validateBody(z.object({ reason: z.string().max(300).optional() }).default({})),
  async (req, res, next) => {
    try {
      const order = await prisma.order.findUnique({
        where: { id: String(req.params.id) },
        include: { items: true },
      });
      if (!order) throw new NotFoundError("Order not found.");

      const isAdminOrSupport = ["MARKETPLACE_ADMIN", "SUPPORT_AGENT"].includes(req.user!.role);
      if (!isAdminOrSupport && order.customerId !== req.user!.id) {
        throw new ForbiddenError();
      }

      if (!canTransitionOrderStatus(order.status as OrderStatus, "CANCELLED")) {
        throw new ConflictError("This order can no longer be cancelled.", "INVALID_ORDER_STATE");
      }

      const hasShipped = order.items.some((i) => i.shippedQuantity > 0);
      if (hasShipped) {
        throw new ConflictError("Items that have already shipped cannot be cancelled.");
      }

      const updated = await prisma.$transaction(async (tx) => {
        await releaseReservationsForOrder(
          tx,
          order.id,
          req.body.reason ?? "Order cancelled",
          req.user!.id
        );

        // If payment was already committed (CONFIRMED/PROCESSING before ship), release committedQty back to onHand
        const committedResv = await tx.stockReservation.findMany({
          where: { orderId: order.id, status: "COMMITTED" },
          include: { allocations: true },
        });
        for (const r of committedResv) {
          await tx.stockReservation.update({
            where: { id: r.id },
            data: { status: "RELEASED" },
          });
          for (const alloc of r.allocations) {
            await tx.$executeRaw`
              UPDATE "InventoryBalance"
              SET "committedQty" = GREATEST(0, "committedQty" - ${alloc.quantity}),
                  "updatedAt" = NOW()
              WHERE "variantId" = ${r.variantId} AND "warehouseId" = ${alloc.warehouseId}
            `;
            await tx.stockMovement.create({
              data: {
                variantId: r.variantId,
                warehouseId: alloc.warehouseId,
                movementType: "RELEASE",
                quantityDelta: alloc.quantity,
                referenceType: "Order",
                referenceId: order.id,
                reason: "Confirmed order cancelled before shipment",
                actorId: req.user!.id,
              },
            });
          }
        }

        const o = await tx.order.update({
          where: { id: order.id },
          data: { status: "CANCELLED", cancelledAt: new Date() },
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
            note: req.body.reason ?? "Order cancelled",
            actorId: req.user!.id,
          },
        });
        await recordAuditLog(
          {
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: "ORDER_CANCELLED",
            entityType: "Order",
            entityId: order.id,
            requestId: req.requestId,
          },
          tx
        );
        return o;
      });

      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { order: updated });
    } catch (err) {
      next(err);
    }
  }
);

// Helper to derive parent Order status from SellerOrderGroup statuses
export async function syncOrderAggregateStatus(orderId: string): Promise<void> {
  const groups = await prisma.sellerOrderGroup.findMany({ where: { orderId } });
  if (groups.length === 0) return;

  const statuses = groups.map((g) => g.status);
  let nextStatus: OrderStatus = "CONFIRMED";

  if (statuses.every((s) => s === "CANCELLED")) {
    nextStatus = "CANCELLED";
  } else if (statuses.every((s) => s === "RETURNED")) {
    nextStatus = "RETURNED";
  } else if (statuses.every((s) => s === "DELIVERED")) {
    nextStatus = "DELIVERED";
  } else if (statuses.some((s) => s === "DELIVERED" || s === "PARTIALLY_DELIVERED")) {
    nextStatus = "PARTIALLY_DELIVERED";
  } else if (statuses.every((s) => s === "SHIPPED")) {
    nextStatus = "SHIPPED";
  } else if (statuses.some((s) => s === "SHIPPED" || s === "PARTIALLY_SHIPPED")) {
    nextStatus = "PARTIALLY_SHIPPED";
  } else if (statuses.some((s) => s === "PROCESSING")) {
    nextStatus = "PROCESSING";
  }

  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order || order.status === nextStatus) return;

  await prisma.order.update({
    where: { id: orderId },
    data: {
      status: nextStatus,
      ...(nextStatus === "DELIVERED" ? { deliveredAt: new Date() } : {}),
    },
  });
  await prisma.orderStatusHistory.create({
    data: {
      orderId,
      fromStatus: order.status,
      toStatus: nextStatus,
      note: "Derived from seller fulfillment progress",
    },
  });
}

// Seller: Mark confirmed order group as PROCESSING
ordersRouter.post(
  "/seller-groups/:groupId/process",
  requireAuth,
  requireRoles("SELLER"),
  async (req, res, next) => {
    try {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
      const group = await prisma.sellerOrderGroup.findUnique({
        where: { id: String(req.params.groupId) },
        include: { order: true },
      });
      if (!group) throw new NotFoundError("Order group not found.");
      if (!seller || group.sellerId !== seller.id) throw new ForbiddenError();
      if (group.order.paymentStatus !== "SUCCEEDED") {
        throw new BadRequestError("Cannot process an unpaid order.");
      }
      if (group.status !== "CONFIRMED") {
        throw new ConflictError("Order group is not in CONFIRMED state.");
      }

      const updated = await prisma.sellerOrderGroup.update({
        where: { id: group.id },
        data: { status: "PROCESSING" },
      });
      await syncOrderAggregateStatus(group.orderId);
      sendSuccess(req, res, { orderGroup: updated });
    } catch (err) {
      next(err);
    }
  }
);
