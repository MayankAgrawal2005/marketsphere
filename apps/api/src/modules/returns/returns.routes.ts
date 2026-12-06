import { Router } from "express";
import { z } from "zod";
import { getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendSuccess } from "../../lib/response.js";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { recordAuditLog } from "../../lib/audit.js";
import { enqueueOutboxEvent } from "../../lib/outbox.js";
import { invalidateCachePrefix } from "../../lib/redis.js";

export const returnsRouter = Router();

const createReturnSchema = z.object({
  orderId: z.string().min(1),
  reason: z.string().min(5).max(500).trim(),
  items: z
    .array(
      z.object({
        orderItemId: z.string().min(1),
        quantity: z.number().int().positive(),
      })
    )
    .min(1),
});

// Customer: My returns
returnsRouter.get("/my", requireAuth, async (req, res, next) => {
  try {
    const returns = await prisma.returnRequest.findMany({
      where: { customerId: req.user!.id },
      orderBy: { createdAt: "desc" },
      include: {
        order: { select: { id: true, orderNumber: true } },
        items: {
          include: {
            orderItem: {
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
          },
        },
        refunds: true,
      },
    });
    sendSuccess(req, res, { returns });
  } catch (err) {
    next(err);
  }
});

// Seller / Support / Warehouse / Admin: List returns
returnsRouter.get(
  "/",
  requireAuth,
  requireRoles("SELLER", "SUPPORT_AGENT", "WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      let where: Record<string, unknown> = {};
      if (req.user!.role === "SELLER") {
        const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
        if (!seller) throw new ForbiddenError();
        where = { items: { some: { orderItem: { sellerOrderGroup: { sellerId: seller.id } } } } };
      }

      const returns = await prisma.returnRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: {
          order: { select: { id: true, orderNumber: true } },
          customer: { select: { id: true, fullName: true, email: true } },
          items: {
          include: {
            orderItem: {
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
          },
        },
          refunds: true,
        },
        take: 100,
      });
      sendSuccess(req, res, { returns });
    } catch (err) {
      next(err);
    }
  }
);

// Customer: Request return within configurable return window (default 7 days)
returnsRouter.post(
  "/",
  requireAuth,
  requireRoles("CUSTOMER"),
  validateBody(createReturnSchema),
  async (req, res, next) => {
    try {
      const order = await prisma.order.findUnique({
        where: { id: req.body.orderId },
        include: { items: true },
      });
      if (!order) throw new NotFoundError("Order not found.");
      if (order.customerId !== req.user!.id) throw new ForbiddenError();

      const setting = await prisma.commissionSetting.findFirst();
      const returnWindowDays = setting?.returnWindowDays ?? getEnv().RETURN_WINDOW_DAYS;

      if (!order.deliveredAt) {
        throw new BadRequestError("Only delivered items can be returned.");
      }
      const windowDeadline = new Date(
        order.deliveredAt.getTime() + returnWindowDays * 24 * 60 * 60 * 1000
      );
      if (new Date() > windowDeadline) {
        throw new BadRequestError(`The ${returnWindowDays}-day return window has expired.`);
      }

      const returnRequest = await prisma.$transaction(async (tx) => {
        const returnItemsData: { orderItemId: string; quantity: number; refundAmountPaise: number }[] = [];

        for (const reqItem of req.body.items) {
          const orderItem = order.items.find((i) => i.id === reqItem.orderItemId);
          if (!orderItem) throw new BadRequestError("Invalid order item for return.");

          // Sum quantities in pending/active return requests to prevent double-claiming
          const activeReturnItems = await tx.returnItem.findMany({
            where: {
              orderItemId: orderItem.id,
              returnRequest: { status: { notIn: ["REJECTED", "CANCELLED"] } },
            },
          });
          const alreadyClaimed = activeReturnItems.reduce((s, r) => s + r.quantity, 0);
          const returnable = orderItem.deliveredQuantity - alreadyClaimed;

          if (reqItem.quantity > returnable) {
            throw new ConflictError(
              `Only ${Math.max(0, returnable)} units of ${orderItem.productNameSnapshot} are eligible for return.`
            );
          }

          // Calculate refund amount using original paid net lineTotalPaise (includes allocated discount)
          const refundAmountPaise = Math.floor(
            (orderItem.lineTotalPaise * reqItem.quantity) / orderItem.quantity
          );

          returnItemsData.push({
            orderItemId: orderItem.id,
            quantity: reqItem.quantity,
            refundAmountPaise,
          });
        }

        return tx.returnRequest.create({
          data: {
            orderId: order.id,
            customerId: req.user!.id,
            status: "REQUESTED",
            reason: req.body.reason,
            items: { create: returnItemsData },
          },
          include: { items: true },
        });
      });

      sendSuccess(req, res, { returnRequest }, 201);
    } catch (err) {
      next(err);
    }
  }
);

// Support / Admin: Approve or reject return request
returnsRouter.post(
  "/:id/review",
  requireAuth,
  requireRoles("SUPPORT_AGENT", "MARKETPLACE_ADMIN"),
  validateBody(
    z.object({
      decision: z.enum(["APPROVED", "REJECTED"]),
      reason: z.string().min(3).max(300).trim(),
    })
  ),
  async (req, res, next) => {
    try {
      const rr = await prisma.returnRequest.findUnique({
        where: { id: String(req.params.id) },
        include: {
          order: { select: { orderNumber: true } },
          customer: { select: { email: true } },
        },
      });
      if (!rr) throw new NotFoundError("Return request not found.");
      if (rr.status !== "REQUESTED") {
        throw new ConflictError("Return request has already been reviewed.");
      }

      const updated = await prisma.returnRequest.update({
        where: { id: rr.id },
        data: {
          status: req.body.decision,
          decisionReason: req.body.reason,
          reviewedById: req.user!.id,
          reviewedAt: new Date(),
        },
      });

      await enqueueOutboxEvent("EMAIL_RETURN_STATUS", "ReturnRequest", rr.id, {
        email: rr.customer.email,
        orderNumber: rr.order.orderNumber,
        decision: req.body.decision,
        reason: req.body.reason,
      });

      await recordAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: `RETURN_${req.body.decision}`,
        entityType: "ReturnRequest",
        entityId: rr.id,
        requestId: req.requestId,
      });

      sendSuccess(req, res, { returnRequest: updated });
    } catch (err) {
      next(err);
    }
  }
);

// Warehouse: Inspect received returned items (restock sellable vs quarantine damaged)
returnsRouter.post(
  "/:id/inspect",
  requireAuth,
  requireRoles("WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"),
  validateBody(
    z.object({
      warehouseId: z.string().min(1),
      inspections: z
        .array(
          z.object({
            returnItemId: z.string().min(1),
            restockableQty: z.number().int().nonnegative(),
            damagedQty: z.number().int().nonnegative(),
            note: z.string().max(300).optional(),
          })
        )
        .min(1),
    })
  ),
  async (req, res, next) => {
    try {
      const rr = await prisma.returnRequest.findUnique({
        where: { id: String(req.params.id) },
        include: { items: { include: { orderItem: true } } },
      });
      if (!rr) throw new NotFoundError("Return request not found.");
      if (rr.status !== "APPROVED" && rr.status !== "RECEIVED") {
        throw new ConflictError("Return request must be approved before inspection.");
      }

      const updated = await prisma.$transaction(async (tx) => {
        let anyRestockable = false;
        for (const insp of req.body.inspections) {
          const rItem = rr.items.find((i) => i.id === insp.returnItemId);
          if (!rItem) throw new BadRequestError("Invalid return item.");
          if (insp.restockableQty + insp.damagedQty !== rItem.quantity) {
            throw new BadRequestError("Inspected quantities must equal returned quantity.");
          }

          await tx.returnItem.update({
            where: { id: rItem.id },
            data: {
              restockableQty: insp.restockableQty,
              damagedQty: insp.damagedQty,
              inspectionNote: insp.note ?? null,
            },
          });

          await tx.orderItem.update({
            where: { id: rItem.orderItemId },
            data: { returnedQuantity: { increment: rItem.quantity } },
          });

          if (insp.restockableQty > 0) {
            anyRestockable = true;
            await tx.inventoryBalance.upsert({
              where: {
                variantId_warehouseId: {
                  variantId: rItem.orderItem.variantId,
                  warehouseId: req.body.warehouseId,
                },
              },
              create: {
                variantId: rItem.orderItem.variantId,
                warehouseId: req.body.warehouseId,
                sellerId: (
                  await tx.product.findUniqueOrThrow({ where: { id: rItem.orderItem.productId } })
                ).sellerId,
                onHandQty: insp.restockableQty,
              },
              update: { onHandQty: { increment: insp.restockableQty } },
            });
            await tx.stockMovement.create({
              data: {
                variantId: rItem.orderItem.variantId,
                warehouseId: req.body.warehouseId,
                movementType: "RETURN_RESTOCK",
                quantityDelta: insp.restockableQty,
                referenceType: "ReturnRequest",
                referenceId: rr.id,
                reason: "Returned item inspected and restocked",
                actorId: req.user!.id,
              },
            });
          }

          if (insp.damagedQty > 0) {
            await tx.inventoryBalance.upsert({
              where: {
                variantId_warehouseId: {
                  variantId: rItem.orderItem.variantId,
                  warehouseId: req.body.warehouseId,
                },
              },
              create: {
                variantId: rItem.orderItem.variantId,
                warehouseId: req.body.warehouseId,
                sellerId: (
                  await tx.product.findUniqueOrThrow({ where: { id: rItem.orderItem.productId } })
                ).sellerId,
                quarantinedQty: insp.damagedQty,
              },
              update: { quarantinedQty: { increment: insp.damagedQty } },
            });
            await tx.stockMovement.create({
              data: {
                variantId: rItem.orderItem.variantId,
                warehouseId: req.body.warehouseId,
                movementType: "QUARANTINE",
                quantityDelta: insp.damagedQty,
                referenceType: "ReturnRequest",
                referenceId: rr.id,
                reason: "Returned item damaged; quarantined",
                actorId: req.user!.id,
              },
            });
          }
        }

        return tx.returnRequest.update({
          where: { id: rr.id },
          data: {
            status: anyRestockable ? "INSPECTED_RESTOCKABLE" : "INSPECTED_DAMAGED",
            inspectedById: req.user!.id,
            inspectedAt: new Date(),
          },
          include: { items: true },
        });
      });

      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { returnRequest: updated });
    } catch (err) {
      next(err);
    }
  }
);
