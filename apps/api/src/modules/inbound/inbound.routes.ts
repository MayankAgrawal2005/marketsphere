import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendSuccess } from "../../lib/response.js";
import { recordAuditLog } from "../../lib/audit.js";
import { enqueueOutboxEvent } from "../../lib/outbox.js";
import { invalidateCachePrefix } from "../../lib/redis.js";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { assertApprovedSeller } from "../sellers/sellers.routes.js";

export const inboundRouter = Router();

const createInboundSchema = z.object({
  warehouseId: z.string().min(1),
  expectedArrivalAt: z.coerce.date().optional(),
  notes: z.string().max(500).trim().optional(),
  items: z
    .array(
      z.object({
        variantId: z.string().min(1),
        expectedQty: z.number().int().positive().max(10000),
      })
    )
    .min(1),
});

const reviewInboundSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  reason: z.string().min(3).max(400).trim(),
});

const dispatchInboundSchema = z.object({
  carrierRef: z.string().min(2).max(120).trim(),
});

const receiveInboundSchema = z.object({
  idempotencyKey: z.string().min(4).max(100),
  notes: z.string().max(500).trim().optional(),
  lines: z
    .array(
      z.object({
        inboundShipmentItemId: z.string().min(1),
        receivedQty: z.number().int().positive(),
        acceptedQty: z.number().int().nonnegative(),
        damagedQty: z.number().int().nonnegative(),
        note: z.string().max(300).trim().optional(),
      })
    )
    .min(1),
});

const completeInboundSchema = z.object({
  reason: z.string().max(400).trim().optional(),
});

async function assertWarehouseOperatorAccess(userId: string, role: string, warehouseId: string) {
  if (role === "MARKETPLACE_ADMIN") return;
  const assignment = await prisma.warehouseOperatorAssignment.findUnique({
    where: { warehouseId_userId: { warehouseId, userId } },
  });
  if (!assignment) {
    throw new ForbiddenError("You are not assigned to this warehouse.");
  }
}

// List inbound shipments scoped by role
inboundRouter.get(
  "/",
  requireAuth,
  requireRoles("SELLER", "WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      let where: Record<string, unknown> = {};
      if (req.user!.role === "SELLER") {
        const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
        if (!seller) throw new ForbiddenError();
        where = { sellerId: seller.id };
      } else if (req.user!.role === "WAREHOUSE_OPERATOR") {
        const assignments = await prisma.warehouseOperatorAssignment.findMany({
          where: { userId: req.user!.id },
          select: { warehouseId: true },
        });
        where = { warehouseId: { in: assignments.map((a) => a.warehouseId) } };
      }

      const shipments = await prisma.inboundShipment.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: {
          seller: { select: { id: true, storeName: true, contactEmail: true } },
          warehouse: { select: { id: true, code: true, name: true, city: true } },
          items: {
            include: {
              variant: {
                select: {
                  id: true,
                  sku: true,
                  title: true,
                  product: { select: { id: true, name: true } },
                },
              },
            },
          },
          receipts: {
            orderBy: { createdAt: "desc" },
            include: { lines: true },
          },
        },
        take: 100,
      });

      sendSuccess(req, res, { shipments });
    } catch (err) {
      next(err);
    }
  }
);

// Seller: Create inbound stock shipment request (does NOT increase inventory)
inboundRouter.post(
  "/",
  requireAuth,
  requireRoles("SELLER"),
  validateBody(createInboundSchema),
  async (req, res, next) => {
    try {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
      if (!seller) throw new NotFoundError("Seller profile not found.");
      assertApprovedSeller(seller.status);

      const warehouse = await prisma.warehouse.findUnique({ where: { id: req.body.warehouseId } });
      if (!warehouse || !warehouse.isActive) {
        throw new BadRequestError("Selected warehouse is unavailable.");
      }

      const variantIds = req.body.items.map((i: { variantId: string }) => i.variantId);
      const variants = await prisma.productVariant.findMany({
        where: { id: { in: variantIds }, deletedAt: null },
        include: { product: true },
      });

      if (variants.length !== variantIds.length) {
        throw new BadRequestError("One or more selected SKUs are invalid.");
      }
      for (const v of variants) {
        if (v.product.sellerId !== seller.id) {
          throw new ForbiddenError("You can only send stock for your own products.");
        }
      }

      const shipmentRef = `INB-${Date.now().toString().slice(-6)}-${crypto
        .randomBytes(2)
        .toString("hex")
        .toUpperCase()}`;

      const shipment = await prisma.$transaction(async (tx) => {
        const created = await tx.inboundShipment.create({
          data: {
            shipmentRef,
            sellerId: seller.id,
            warehouseId: warehouse.id,
            status: "REQUESTED",
            expectedArrivalAt: req.body.expectedArrivalAt ?? null,
            notes: req.body.notes ?? null,
            items: {
              create: req.body.items.map((i: { variantId: string; expectedQty: number }) => ({
                variantId: i.variantId,
                expectedQty: i.expectedQty,
              })),
            },
          },
          include: {
            warehouse: { select: { id: true, code: true, name: true } },
            items: { include: { variant: { include: { product: { select: { name: true } } } } } },
          },
        });

        await tx.notification.create({
          data: {
            userId: seller.userId,
            type: "INBOUND_SHIPMENT",
            title: `Stock shipment ${shipmentRef} requested`,
            message: `Your inbound shipment to ${warehouse.name} is awaiting warehouse review.`,
            link: "/seller/shipments",
          },
        });

        await enqueueOutboxEvent(
          "EMAIL_INBOUND_SHIPMENT_UPDATE",
          "InboundShipment",
          created.id,
          {
            email: seller.contactEmail,
            storeName: seller.storeName,
            shipmentRef,
            status: "REQUESTED",
            warehouseName: warehouse.name,
          },
          tx
        );

        await recordAuditLog(
          {
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: "INBOUND_SHIPMENT_REQUESTED",
            entityType: "InboundShipment",
            entityId: created.id,
            requestId: req.requestId,
          },
          tx
        );

        return created;
      });

      sendSuccess(req, res, { shipment }, 201);
    } catch (err) {
      next(err);
    }
  }
);

// Warehouse / Admin: Approve or reject inbound shipment
inboundRouter.post(
  "/:id/review",
  requireAuth,
  requireRoles("WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"),
  validateBody(reviewInboundSchema),
  async (req, res, next) => {
    try {
      const shipment = await prisma.inboundShipment.findUnique({
        where: { id: String(req.params.id) },
        include: { seller: true, warehouse: true },
      });
      if (!shipment) throw new NotFoundError("Stock shipment not found.");
      await assertWarehouseOperatorAccess(req.user!.id, req.user!.role, shipment.warehouseId);

      if (shipment.status !== "REQUESTED") {
        throw new ConflictError("Only requested shipments can be reviewed.");
      }

      const updated = await prisma.$transaction(async (tx) => {
        const s = await tx.inboundShipment.update({
          where: { id: shipment.id },
          data: {
            status: req.body.decision,
            decisionReason: req.body.reason,
            reviewedById: req.user!.id,
            reviewedAt: new Date(),
          },
        });

        await tx.notification.create({
          data: {
            userId: shipment.seller.userId,
            type: "INBOUND_SHIPMENT",
            title: `Stock shipment ${shipment.shipmentRef} ${req.body.decision.toLowerCase()}`,
            message: req.body.reason,
            link: "/seller/shipments",
          },
        });

        await enqueueOutboxEvent(
          "EMAIL_INBOUND_SHIPMENT_UPDATE",
          "InboundShipment",
          shipment.id,
          {
            email: shipment.seller.contactEmail,
            storeName: shipment.seller.storeName,
            shipmentRef: shipment.shipmentRef,
            status: req.body.decision,
            warehouseName: shipment.warehouse.name,
            note: req.body.reason,
          },
          tx
        );

        return s;
      });

      sendSuccess(req, res, { shipment: updated });
    } catch (err) {
      next(err);
    }
  }
);

// Seller: Mark approved shipment as dispatched (IN_TRANSIT)
inboundRouter.post(
  "/:id/dispatch",
  requireAuth,
  requireRoles("SELLER"),
  validateBody(dispatchInboundSchema),
  async (req, res, next) => {
    try {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
      const shipment = await prisma.inboundShipment.findUnique({
        where: { id: String(req.params.id) },
      });
      if (!shipment) throw new NotFoundError("Stock shipment not found.");
      if (!seller || shipment.sellerId !== seller.id) throw new ForbiddenError();

      if (shipment.status !== "APPROVED") {
        throw new ConflictError("Only approved shipments can be dispatched.");
      }

      const updated = await prisma.inboundShipment.update({
        where: { id: shipment.id },
        data: {
          status: "IN_TRANSIT",
          carrierRef: req.body.carrierRef,
          dispatchedAt: new Date(),
        },
      });
      sendSuccess(req, res, { shipment: updated });
    } catch (err) {
      next(err);
    }
  }
);

// Seller: Cancel shipment if REQUESTED or APPROVED
inboundRouter.post("/:id/cancel", requireAuth, requireRoles("SELLER"), async (req, res, next) => {
  try {
    const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
    const shipment = await prisma.inboundShipment.findUnique({
      where: { id: String(req.params.id) },
    });
    if (!shipment) throw new NotFoundError("Stock shipment not found.");
    if (!seller || shipment.sellerId !== seller.id) throw new ForbiddenError();

    if (!["REQUESTED", "APPROVED"].includes(shipment.status)) {
      throw new ConflictError("This stock shipment can no longer be cancelled.");
    }

    const updated = await prisma.inboundShipment.update({
      where: { id: shipment.id },
      data: { status: "CANCELLED" },
    });
    sendSuccess(req, res, { shipment: updated });
  } catch (err) {
    next(err);
  }
});

// Warehouse / Admin: Receive and inspect stock (atomic inventory creation/replenishment + ledger)
inboundRouter.post(
  "/:id/receive",
  requireAuth,
  requireRoles("WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"),
  validateBody(receiveInboundSchema),
  async (req, res, next) => {
    try {
      const existingReceipt = await prisma.inboundReceipt.findUnique({
        where: { idempotencyKey: req.body.idempotencyKey },
        include: { lines: true },
      });
      if (existingReceipt) {
        sendSuccess(req, res, { receipt: existingReceipt, deduplicated: true });
        return;
      }

      const shipment = await prisma.inboundShipment.findUnique({
        where: { id: String(req.params.id) },
        include: { seller: true, warehouse: true, items: true },
      });
      if (!shipment) throw new NotFoundError("Stock shipment not found.");
      await assertWarehouseOperatorAccess(req.user!.id, req.user!.role, shipment.warehouseId);

      if (!["APPROVED", "IN_TRANSIT", "RECEIVING", "PARTIALLY_RECEIVED"].includes(shipment.status)) {
        throw new ConflictError("This stock shipment is not eligible for receiving.");
      }

      const result = await prisma.$transaction(async (tx) => {
        const receipt = await tx.inboundReceipt.create({
          data: {
            inboundShipmentId: shipment.id,
            warehouseId: shipment.warehouseId,
            actorId: req.user!.id,
            idempotencyKey: req.body.idempotencyKey,
            notes: req.body.notes ?? null,
          },
        });

        for (const line of req.body.lines as z.infer<typeof receiveInboundSchema>["lines"]) {
          if (line.acceptedQty + line.damagedQty !== line.receivedQty) {
            throw new BadRequestError("Accepted plus damaged quantity must equal received quantity.");
          }

          const sItem = shipment.items.find((i) => i.id === line.inboundShipmentItemId);
          if (!sItem) throw new BadRequestError("Invalid shipment line item.");

          const remaining = sItem.expectedQty - sItem.receivedQty;
          if (line.receivedQty > remaining) {
            throw new ConflictError(
              "Received quantity cannot exceed the remaining shipment quantity.",
              "EXCEEDS_REMAINING"
            );
          }

          await tx.inboundReceiptLine.create({
            data: {
              receiptId: receipt.id,
              inboundShipmentItemId: sItem.id,
              receivedQty: line.receivedQty,
              acceptedQty: line.acceptedQty,
              damagedQty: line.damagedQty,
              note: line.note ?? null,
            },
          });

          await tx.inboundShipmentItem.update({
            where: { id: sItem.id },
            data: {
              receivedQty: { increment: line.receivedQty },
              acceptedQty: { increment: line.acceptedQty },
              damagedQty: { increment: line.damagedQty },
              ...(line.note ? { inspectionNote: line.note } : {}),
            },
          });

          // Ensure InventoryBalance exists and update atomically
          await tx.inventoryBalance.upsert({
            where: {
              variantId_warehouseId: {
                variantId: sItem.variantId,
                warehouseId: shipment.warehouseId,
              },
            },
            create: {
              variantId: sItem.variantId,
              warehouseId: shipment.warehouseId,
              sellerId: shipment.sellerId,
              onHandQty: line.acceptedQty,
              quarantinedQty: line.damagedQty,
            },
            update: {
              ...(line.acceptedQty > 0 ? { onHandQty: { increment: line.acceptedQty } } : {}),
              ...(line.damagedQty > 0 ? { quarantinedQty: { increment: line.damagedQty } } : {}),
            },
          });

          if (line.acceptedQty > 0) {
            await tx.stockMovement.create({
              data: {
                variantId: sItem.variantId,
                warehouseId: shipment.warehouseId,
                movementType: "RECEIPT",
                quantityDelta: line.acceptedQty,
                referenceType: "InboundShipment",
                referenceId: shipment.id,
                reason: `Inbound stock received (${shipment.shipmentRef})`,
                actorId: req.user!.id,
                idempotencyKey: `inb-acc-${receipt.id}-${sItem.id}`,
              },
            });
          }

          if (line.damagedQty > 0) {
            await tx.stockMovement.create({
              data: {
                variantId: sItem.variantId,
                warehouseId: shipment.warehouseId,
                movementType: "QUARANTINE",
                quantityDelta: line.damagedQty,
                referenceType: "InboundShipment",
                referenceId: shipment.id,
                reason: `Damaged units quarantined on receipt (${shipment.shipmentRef})`,
                actorId: req.user!.id,
                idempotencyKey: `inb-dmg-${receipt.id}-${sItem.id}`,
              },
            });
          }
        }

        const updatedItems = await tx.inboundShipmentItem.findMany({
          where: { inboundShipmentId: shipment.id },
        });
        const allReceived = updatedItems.every((i) => i.receivedQty >= i.expectedQty);
        const nextStatus = allReceived ? "COMPLETED" : "PARTIALLY_RECEIVED";

        const updatedShipment = await tx.inboundShipment.update({
          where: { id: shipment.id },
          data: {
            status: nextStatus,
            ...(allReceived ? { completedAt: new Date() } : {}),
          },
          include: { items: true },
        });

        await tx.notification.create({
          data: {
            userId: shipment.seller.userId,
            type: "INBOUND_SHIPMENT",
            title: `Stock shipment ${shipment.shipmentRef} ${
              allReceived ? "received" : "partially received"
            }`,
            message: `${shipment.warehouse.name} recorded an inventory receipt.`,
            link: "/seller/inventory",
          },
        });

        await enqueueOutboxEvent(
          "EMAIL_INBOUND_SHIPMENT_UPDATE",
          "InboundShipment",
          shipment.id,
          {
            email: shipment.seller.contactEmail,
            storeName: shipment.seller.storeName,
            shipmentRef: shipment.shipmentRef,
            status: nextStatus,
            warehouseName: shipment.warehouse.name,
          },
          tx
        );

        await recordAuditLog(
          {
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: "INBOUND_STOCK_RECEIVED",
            entityType: "InboundShipment",
            entityId: shipment.id,
            metadata: { receiptId: receipt.id, status: nextStatus },
            requestId: req.requestId,
          },
          tx
        );

        return { receipt, shipment: updatedShipment };
      });

      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, result, 201);
    } catch (err) {
      next(err);
    }
  }
);

// Warehouse / Admin: Explicitly close partial shipment and record missing units
inboundRouter.post(
  "/:id/complete",
  requireAuth,
  requireRoles("WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"),
  validateBody(completeInboundSchema),
  async (req, res, next) => {
    try {
      const shipment = await prisma.inboundShipment.findUnique({
        where: { id: String(req.params.id) },
        include: { seller: true, warehouse: true, items: true },
      });
      if (!shipment) throw new NotFoundError("Stock shipment not found.");
      await assertWarehouseOperatorAccess(req.user!.id, req.user!.role, shipment.warehouseId);

      if (!["RECEIVING", "PARTIALLY_RECEIVED"].includes(shipment.status)) {
        throw new ConflictError("Only partially received shipments can be explicitly closed.");
      }

      const hasMissing = shipment.items.some((i) => i.expectedQty - i.receivedQty > 0);
      if (hasMissing && (!req.body.reason || req.body.reason.length < 3)) {
        throw new BadRequestError("Please provide a discrepancy reason for missing units.");
      }

      const updated = await prisma.$transaction(async (tx) => {
        for (const item of shipment.items) {
          const missing = Math.max(0, item.expectedQty - item.receivedQty);
          if (missing > 0) {
            await tx.inboundShipmentItem.update({
              where: { id: item.id },
              data: { missingQty: missing },
            });
          }
        }
        const s = await tx.inboundShipment.update({
          where: { id: shipment.id },
          data: {
            status: "COMPLETED",
            completedAt: new Date(),
            ...(req.body.reason ? { decisionReason: req.body.reason } : {}),
          },
        });
        await enqueueOutboxEvent(
          "EMAIL_INBOUND_SHIPMENT_UPDATE",
          "InboundShipment",
          shipment.id,
          {
            email: shipment.seller.contactEmail,
            storeName: shipment.seller.storeName,
            shipmentRef: shipment.shipmentRef,
            status: "COMPLETED",
            warehouseName: shipment.warehouse.name,
            note: req.body.reason ?? "Receiving completed",
          },
          tx
        );
        return s;
      });

      sendSuccess(req, res, { shipment: updated });
    } catch (err) {
      next(err);
    }
  }
);
