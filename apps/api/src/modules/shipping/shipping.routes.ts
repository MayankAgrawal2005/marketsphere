import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendSuccess } from "../../lib/response.js";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { syncOrderAggregateStatus } from "../orders/orders.routes.js";
import { invalidateCachePrefix } from "../../lib/redis.js";

export const shippingRouter = Router();

/**
 * EasyPost / external carrier boundary for Phase 2.
 * In Phase 1, internal fulfillment is clearly marked providerMode = "internal".
 */
export interface IShippingProvider {
  createLabel(shipmentId: string): Promise<{ trackingNumber: string; carrier: string; providerMode: string }>;
}

const internalShippingProvider: IShippingProvider = {
  async createLabel(shipmentId: string) {
    return {
      trackingNumber: `MS-TRK-${shipmentId.slice(-6).toUpperCase()}-${crypto
        .randomBytes(2)
        .toString("hex")
        .toUpperCase()}`,
      carrier: "MarketSphere Internal",
      providerMode: "internal",
    };
  },
};

async function getOperatorWarehouseIds(userId: string, role: string): Promise<string[] | null> {
  if (role === "MARKETPLACE_ADMIN") return null;
  const assignments = await prisma.warehouseOperatorAssignment.findMany({
    where: { userId },
    select: { warehouseId: true },
  });
  return assignments.map((a) => a.warehouseId);
}

// Warehouse: Fulfillment queue (confirmed/processing seller order groups with unshipped items)
shippingRouter.get(
  "/queue",
  requireAuth,
  requireRoles("WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      const assignedWarehouseIds = await getOperatorWarehouseIds(req.user!.id, req.user!.role);

      const groups = await prisma.sellerOrderGroup.findMany({
        where: {
          status: { in: ["CONFIRMED", "PROCESSING", "PARTIALLY_SHIPPED"] },
          order: { paymentStatus: "SUCCEEDED" },
        },
        include: {
          order: {
            select: {
              id: true,
              orderNumber: true,
              shippingAddressSnapshot: true,
              createdAt: true,
              reservations: {
                where: { status: "COMMITTED" },
                include: { allocations: { include: { warehouse: true } } },
              },
            },
          },
          seller: { select: { id: true, storeName: true } },
          items: true,
          shipments: { include: { items: true, warehouse: true } },
        },
        orderBy: { createdAt: "asc" },
        take: 100,
      });

      const filtered = groups.filter((g) => {
        const hasRemaining = g.items.some(
          (i) => i.quantity - i.cancelledQuantity - i.shippedQuantity > 0
        );
        if (!hasRemaining) return false;
        if (!assignedWarehouseIds) return true;
        return g.order.reservations.some((r) =>
          r.allocations.some((a) => assignedWarehouseIds.includes(a.warehouseId))
        );
      });

      sendSuccess(req, res, { queue: filtered });
    } catch (err) {
      next(err);
    }
  }
);

// List shipments for warehouse / seller / admin
shippingRouter.get(
  "/",
  requireAuth,
  requireRoles("WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN", "SELLER"),
  async (req, res, next) => {
    try {
      let where: Record<string, unknown> = {};
      if (req.user!.role === "WAREHOUSE_OPERATOR") {
        const ids = await getOperatorWarehouseIds(req.user!.id, req.user!.role);
        where = { warehouseId: { in: ids ?? [] } };
      } else if (req.user!.role === "SELLER") {
        const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
        if (!seller) throw new ForbiddenError();
        where = { sellerOrderGroup: { sellerId: seller.id } };
      }

      const shipments = await prisma.shipment.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: {
          warehouse: { select: { id: true, code: true, name: true } },
          sellerOrderGroup: {
            select: {
              id: true,
              seller: { select: { storeName: true } },
              order: { select: { id: true, orderNumber: true, shippingAddressSnapshot: true } },
            },
          },
          items: { include: { orderItem: true } },
          statusHistory: { orderBy: { createdAt: "asc" } },
        },
        take: 100,
      });
      sendSuccess(req, res, { shipments });
    } catch (err) {
      next(err);
    }
  }
);

// Create shipment and atomically claim fulfillment for selected quantities
shippingRouter.post(
  "/",
  requireAuth,
  requireRoles("WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN", "SELLER"),
  validateBody(
    z.object({
      sellerOrderGroupId: z.string().min(1),
      warehouseId: z.string().min(1),
      items: z
        .array(
          z.object({
            orderItemId: z.string().min(1),
            quantity: z.number().int().positive(),
          })
        )
        .min(1),
    })
  ),
  async (req, res, next) => {
    try {
      const assignedIds = await getOperatorWarehouseIds(req.user!.id, req.user!.role);
      if (assignedIds && !assignedIds.includes(req.body.warehouseId)) {
        throw new ForbiddenError("You are not assigned to this warehouse.");
      }

      const group = await prisma.sellerOrderGroup.findUnique({
        where: { id: req.body.sellerOrderGroupId },
        include: { order: true, items: true },
      });
      if (!group) throw new NotFoundError("Order group not found.");
      if (group.order.paymentStatus !== "SUCCEEDED") {
        throw new BadRequestError("Cannot create shipment for an unpaid order.");
      }
      if (group.status === "CANCELLED") {
        throw new ConflictError("Cannot ship a cancelled order.");
      }

      if (req.user!.role === "SELLER") {
        const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
        if (!seller || group.sellerId !== seller.id) throw new ForbiddenError();
      }

      const shipment = await prisma.$transaction(async (tx) => {
        for (const reqItem of req.body.items) {
          const orderItem = group.items.find((i) => i.id === reqItem.orderItemId);
          if (!orderItem) throw new BadRequestError("Invalid order item.");
          const remaining =
            orderItem.quantity - orderItem.cancelledQuantity - orderItem.shippedQuantity;
          if (reqItem.quantity > remaining) {
            throw new ConflictError(
              `Cannot ship ${reqItem.quantity} units of ${orderItem.productNameSnapshot}; only ${remaining} remaining.`
            );
          }
          await tx.orderItem.update({
            where: { id: orderItem.id },
            data: { shippedQuantity: { increment: reqItem.quantity } },
          });
        }

        const tempId = crypto.randomUUID();
        const label = await internalShippingProvider.createLabel(tempId);

        const created = await tx.shipment.create({
          data: {
            sellerOrderGroupId: group.id,
            warehouseId: req.body.warehouseId,
            trackingNumber: label.trackingNumber,
            carrier: label.carrier,
            providerMode: label.providerMode,
            status: "CLAIMED",
            claimedById: req.user!.id,
            items: {
              create: req.body.items.map((i: { orderItemId: string; quantity: number }) => ({
                orderItemId: i.orderItemId,
                quantity: i.quantity,
              })),
            },
            statusHistory: {
              create: {
                status: "CLAIMED",
                note: "Fulfillment task claimed",
                actorId: req.user!.id,
              },
            },
          },
          include: { items: true, statusHistory: true },
        });

        await tx.sellerOrderGroup.update({
          where: { id: group.id },
          data: { status: "PROCESSING" },
        });

        return created;
      });

      await syncOrderAggregateStatus(group.orderId);
      sendSuccess(req, res, { shipment }, 201);
    } catch (err) {
      next(err);
    }
  }
);

// Advance shipment status: CLAIMED -> PICKED -> PACKED -> DISPATCHED -> IN_TRANSIT -> DELIVERED
const SHIPMENT_NEXT: Record<string, string[]> = {
  PENDING: ["CLAIMED"],
  CLAIMED: ["PICKED"],
  PICKED: ["PACKED"],
  PACKED: ["DISPATCHED"],
  DISPATCHED: ["IN_TRANSIT", "DELIVERED"],
  IN_TRANSIT: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

shippingRouter.post(
  "/:id/advance",
  requireAuth,
  requireRoles("WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN", "SELLER"),
  validateBody(
    z.object({
      status: z.enum(["PICKED", "PACKED", "DISPATCHED", "IN_TRANSIT", "DELIVERED"]),
      note: z.string().max(300).optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const shipment = await prisma.shipment.findUnique({
        where: { id: String(req.params.id) },
        include: {
          items: { include: { orderItem: true } },
          sellerOrderGroup: { include: { items: true } },
        },
      });
      if (!shipment) throw new NotFoundError("Shipment not found.");

      const assignedIds = await getOperatorWarehouseIds(req.user!.id, req.user!.role);
      if (assignedIds && !assignedIds.includes(shipment.warehouseId)) {
        throw new ForbiddenError("You are not assigned to this warehouse.");
      }

      const allowed = SHIPMENT_NEXT[shipment.status] ?? [];
      if (!allowed.includes(req.body.status)) {
        throw new ConflictError(
          `Cannot transition shipment from ${shipment.status} to ${req.body.status}.`
        );
      }

      const updated = await prisma.$transaction(async (tx) => {
        if (req.body.status === "DISPATCHED") {
          // Reduce physical onHandQty and committedQty upon dispatch
          for (const sItem of shipment.items) {
            await tx.$executeRaw`
              UPDATE "InventoryBalance"
              SET "onHandQty" = GREATEST(0, "onHandQty" - ${sItem.quantity}),
                  "committedQty" = GREATEST(0, "committedQty" - ${sItem.quantity}),
                  "updatedAt" = NOW()
              WHERE "variantId" = ${sItem.orderItem.variantId}
                AND "warehouseId" = ${shipment.warehouseId}
            `;
            await tx.stockMovement.create({
              data: {
                variantId: sItem.orderItem.variantId,
                warehouseId: shipment.warehouseId,
                movementType: "DISPATCH",
                quantityDelta: -sItem.quantity,
                referenceType: "Shipment",
                referenceId: shipment.id,
                reason: "Shipment dispatched to customer",
                actorId: req.user!.id,
                idempotencyKey: `dispatch-${shipment.id}-${sItem.orderItemId}`,
              },
            });
          }

          // Update sellerOrderGroup status to SHIPPED or PARTIALLY_SHIPPED
          const allItems = await tx.orderItem.findMany({
            where: { sellerOrderGroupId: shipment.sellerOrderGroupId },
          });
          const fullyShipped = allItems.every(
            (i) => i.shippedQuantity >= i.quantity - i.cancelledQuantity
          );
          await tx.sellerOrderGroup.update({
            where: { id: shipment.sellerOrderGroupId },
            data: { status: fullyShipped ? "SHIPPED" : "PARTIALLY_SHIPPED" },
          });
        }

        if (req.body.status === "DELIVERED") {
          for (const sItem of shipment.items) {
            await tx.orderItem.update({
              where: { id: sItem.orderItemId },
              data: { deliveredQuantity: { increment: sItem.quantity } },
            });
          }
          const allItems = await tx.orderItem.findMany({
            where: { sellerOrderGroupId: shipment.sellerOrderGroupId },
          });
          const fullyDelivered = allItems.every(
            (i) => i.deliveredQuantity >= i.quantity - i.cancelledQuantity
          );
          await tx.sellerOrderGroup.update({
            where: { id: shipment.sellerOrderGroupId },
            data: { status: fullyDelivered ? "DELIVERED" : "PARTIALLY_DELIVERED" },
          });

          // Mark commission entry eligible after return window
          const setting = await tx.commissionSetting.findFirst();
          const returnDays = setting?.returnWindowDays ?? 7;
          const eligibleAt = new Date(Date.now() + returnDays * 24 * 60 * 60 * 1000);
          await tx.commissionEntry.updateMany({
            where: { sellerOrderGroupId: shipment.sellerOrderGroupId },
            data: { eligibleForPayoutAt: eligibleAt },
          });
        }

        const s = await tx.shipment.update({
          where: { id: shipment.id },
          data: {
            status: req.body.status,
            ...(req.body.status === "DISPATCHED" ? { dispatchedAt: new Date() } : {}),
            ...(req.body.status === "DELIVERED" ? { deliveredAt: new Date() } : {}),
          },
          include: { statusHistory: { orderBy: { createdAt: "asc" } } },
        });

        await tx.shipmentStatusHistory.create({
          data: {
            shipmentId: shipment.id,
            status: req.body.status,
            note: req.body.note ?? `Shipment marked ${req.body.status.toLowerCase()}`,
            actorId: req.user!.id,
          },
        });

        return s;
      });

      await syncOrderAggregateStatus(shipment.sellerOrderGroup.orderId);
      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { shipment: updated });
    } catch (err) {
      next(err);
    }
  }
);
