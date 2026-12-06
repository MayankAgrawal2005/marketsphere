import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendPaginated, sendSuccess } from "../../lib/response.js";
import { ForbiddenError } from "../../lib/errors.js";
import { recordStockMovementAndAdjustBalance } from "./inventory.service.js";

export const inventoryRouter = Router();

const stockOperationSchema = z.object({
  variantId: z.string().min(1),
  warehouseId: z.string().min(1),
  movementType: z.enum(["RECEIPT", "ADJUSTMENT", "QUARANTINE"]),
  quantity: z.number().int().refine((n) => n !== 0, "Quantity cannot be zero"),
  reason: z.string().min(3).max(300).trim(),
  idempotencyKey: z.string().max(100).optional(),
});

async function assertWarehouseAccess(userId: string, role: string, warehouseId: string) {
  if (role === "MARKETPLACE_ADMIN") return;
  const assignment = await prisma.warehouseOperatorAssignment.findUnique({
    where: { warehouseId_userId: { warehouseId, userId } },
  });
  if (!assignment) {
    throw new ForbiddenError("You are not assigned to this warehouse.");
  }
}

// Inventory balances (scoped by role)
inventoryRouter.get(
  "/balances",
  requireAuth,
  requireRoles("SELLER", "WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      const warehouseId = typeof req.query.warehouseId === "string" ? req.query.warehouseId : undefined;
      let where: Record<string, unknown> = {};

      if (req.user!.role === "SELLER") {
        const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
        if (!seller) throw new ForbiddenError();
        where = { sellerId: seller.id };
      } else if (req.user!.role === "WAREHOUSE_OPERATOR") {
        const assigned = await prisma.warehouseOperatorAssignment.findMany({
          where: { userId: req.user!.id },
          select: { warehouseId: true },
        });
        const assignedIds = assigned.map((a) => a.warehouseId);
        if (warehouseId && !assignedIds.includes(warehouseId)) {
          throw new ForbiddenError("You are not assigned to this warehouse.");
        }
        where = { warehouseId: warehouseId ?? { in: assignedIds } };
      } else if (warehouseId) {
        where = { warehouseId };
      }

      const balances = await prisma.inventoryBalance.findMany({
        where,
        include: {
          warehouse: { select: { id: true, code: true, name: true, city: true } },
          seller: { select: { id: true, storeName: true } },
          variant: {
            select: {
              id: true,
              sku: true,
              title: true,
              pricePaise: true,
              product: { select: { id: true, name: true, slug: true } },
            },
          },
        },
        orderBy: { updatedAt: "desc" },
        take: 200,
      });

      const enriched = balances.map((b) => ({
        ...b,
        availableQty: Math.max(0, b.onHandQty - b.reservedQty - b.committedQty),
      }));

      sendSuccess(req, res, { balances: enriched });
    } catch (err) {
      next(err);
    }
  }
);

// Stock receipt / adjustment / quarantine
inventoryRouter.post(
  "/movements",
  requireAuth,
  requireRoles("WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN", "SELLER"),
  validateBody(stockOperationSchema),
  async (req, res, next) => {
    try {
      if (req.user!.role === "WAREHOUSE_OPERATOR") {
        await assertWarehouseAccess(req.user!.id, req.user!.role, req.body.warehouseId);
      } else if (req.user!.role === "SELLER") {
        if (req.body.movementType !== "RECEIPT") {
          throw new ForbiddenError("Sellers may only submit stock receipts.");
        }
        const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
        const variant = await prisma.productVariant.findUnique({
          where: { id: req.body.variantId },
          include: { product: true },
        });
        if (!seller || !variant || variant.product.sellerId !== seller.id) {
          throw new ForbiddenError("You can only receive stock for your own products.");
        }
      }

      const movement = await recordStockMovementAndAdjustBalance({
        ...req.body,
        actorId: req.user!.id,
      });
      sendSuccess(req, res, { movement }, 201);
    } catch (err) {
      next(err);
    }
  }
);

// Stock movement ledger history
inventoryRouter.get(
  "/movements",
  requireAuth,
  requireRoles("SELLER", "WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
      let where: Record<string, unknown> = {};

      if (req.user!.role === "WAREHOUSE_OPERATOR") {
        const assigned = await prisma.warehouseOperatorAssignment.findMany({
          where: { userId: req.user!.id },
          select: { warehouseId: true },
        });
        where = { warehouseId: { in: assigned.map((a) => a.warehouseId) } };
      } else if (req.user!.role === "SELLER") {
        const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
        if (!seller) throw new ForbiddenError();
        where = { variant: { product: { sellerId: seller.id } } };
      }

      const [items, total] = await Promise.all([
        prisma.stockMovement.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { createdAt: "desc" },
          include: {
            warehouse: { select: { id: true, code: true, name: true } },
            variant: { select: { id: true, sku: true, title: true, product: { select: { name: true } } } },
            actor: { select: { id: true, fullName: true, role: true } },
          },
        }),
        prisma.stockMovement.count({ where }),
      ]);

      sendPaginated(req, res, items, page, limit, total);
    } catch (err) {
      next(err);
    }
  }
);
