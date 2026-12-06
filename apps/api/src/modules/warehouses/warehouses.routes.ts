import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendSuccess } from "../../lib/response.js";
import { recordAuditLog } from "../../lib/audit.js";
import { NotFoundError } from "../../lib/errors.js";

export const warehousesRouter = Router();

const warehouseSchema = z.object({
  code: z.string().min(2).max(20).trim().toUpperCase(),
  name: z.string().min(2).max(120).trim(),
  city: z.string().min(2).max(80).trim(),
  state: z.string().min(2).max(80).trim(),
  address: z.string().min(5).max(300).trim(),
  isActive: z.boolean().default(true),
});

// List warehouses (operators see only assigned warehouses; admin/sellers see active warehouses)
warehousesRouter.get(
  "/",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN", "WAREHOUSE_OPERATOR", "SELLER"),
  async (req, res, next) => {
    try {
      if (req.user!.role === "WAREHOUSE_OPERATOR") {
        const assignments = await prisma.warehouseOperatorAssignment.findMany({
          where: { userId: req.user!.id },
          include: { warehouse: true },
        });
        sendSuccess(req, res, { warehouses: assignments.map((a) => a.warehouse) });
        return;
      }

      const warehouses = await prisma.warehouse.findMany({
        where: req.user!.role === "SELLER" ? { isActive: true } : {},
        orderBy: { name: "asc" },
        include: {
          _count: { select: { operatorAssignments: true, inventoryBalances: true } },
        },
      });
      sendSuccess(req, res, { warehouses });
    } catch (err) {
      next(err);
    }
  }
);

warehousesRouter.post(
  "/",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  validateBody(warehouseSchema),
  async (req, res, next) => {
    try {
      const warehouse = await prisma.warehouse.create({ data: req.body });
      await recordAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: "WAREHOUSE_CREATED",
        entityType: "Warehouse",
        entityId: warehouse.id,
        requestId: req.requestId,
      });
      sendSuccess(req, res, { warehouse }, 201);
    } catch (err) {
      next(err);
    }
  }
);

warehousesRouter.patch(
  "/:id",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  validateBody(warehouseSchema.partial()),
  async (req, res, next) => {
    try {
      const existing = await prisma.warehouse.findUnique({ where: { id: String(req.params.id) } });
      if (!existing) throw new NotFoundError("Warehouse not found.");
      const warehouse = await prisma.warehouse.update({
        where: { id: existing.id },
        data: req.body,
      });
      sendSuccess(req, res, { warehouse });
    } catch (err) {
      next(err);
    }
  }
);

warehousesRouter.post(
  "/:id/operators",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  validateBody(z.object({ userId: z.string().min(1) })),
  async (req, res, next) => {
    try {
      const warehouse = await prisma.warehouse.findUnique({ where: { id: String(req.params.id) } });
      if (!warehouse) throw new NotFoundError("Warehouse not found.");

      const assignment = await prisma.warehouseOperatorAssignment.upsert({
        where: { warehouseId_userId: { warehouseId: warehouse.id, userId: req.body.userId } },
        create: { warehouseId: warehouse.id, userId: req.body.userId },
        update: {},
      });
      sendSuccess(req, res, { assignment }, 201);
    } catch (err) {
      next(err);
    }
  }
);

warehousesRouter.delete(
  "/:id/operators/:userId",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      await prisma.warehouseOperatorAssignment.deleteMany({
        where: { warehouseId: String(req.params.id), userId: String(req.params.userId) },
      });
      sendSuccess(req, res, { removed: true });
    } catch (err) {
      next(err);
    }
  }
);
