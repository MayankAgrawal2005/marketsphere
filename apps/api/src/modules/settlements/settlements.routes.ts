import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendSuccess } from "../../lib/response.js";
import { ConflictError, ForbiddenError } from "../../lib/errors.js";
import { recordAuditLog } from "../../lib/audit.js";

export const settlementsRouter = Router();

// Admin: Get/update commission and policy settings
settlementsRouter.get(
  "/settings",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      let setting = await prisma.commissionSetting.findFirst();
      if (!setting) {
        setting = await prisma.commissionSetting.create({
          data: { defaultBps: 1000, returnWindowDays: 7, reservationMinutes: 15 },
        });
      }
      sendSuccess(req, res, { setting });
    } catch (err) {
      next(err);
    }
  }
);

settlementsRouter.patch(
  "/settings",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  validateBody(
    z.object({
      defaultBps: z.number().int().min(0).max(5000).optional(),
      returnWindowDays: z.number().int().min(1).max(60).optional(),
      reservationMinutes: z.number().int().min(5).max(60).optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const existing = await prisma.commissionSetting.findFirst();
      const setting = existing
        ? await prisma.commissionSetting.update({
            where: { id: existing.id },
            data: { ...req.body, updatedById: req.user!.id },
          })
        : await prisma.commissionSetting.create({
            data: { ...req.body, updatedById: req.user!.id },
          });
      await recordAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: "COMMISSION_SETTINGS_UPDATED",
        entityType: "CommissionSetting",
        entityId: setting.id,
        metadata: req.body,
        requestId: req.requestId,
      });
      sendSuccess(req, res, { setting });
    } catch (err) {
      next(err);
    }
  }
);

// Seller: Financial statement (gross, discounts, commission, refund adjustments, net proceeds, settlements)
settlementsRouter.get(
  "/seller/statement",
  requireAuth,
  requireRoles("SELLER"),
  async (req, res, next) => {
    try {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
      if (!seller) throw new ForbiddenError();

      const entries = await prisma.commissionEntry.findMany({
        where: { sellerId: seller.id },
        orderBy: { createdAt: "desc" },
        include: {
          sellerOrderGroup: {
            select: {
              id: true,
              status: true,
              order: { select: { id: true, orderNumber: true, createdAt: true } },
            },
          },
          settlementItem: {
            include: { batch: { select: { batchNumber: true, processedAt: true, isSimulated: true } } },
          },
        },
      });

      const summary = entries.reduce(
        (acc, e) => {
          acc.grossPaise += e.grossPaise;
          acc.discountPaise += e.discountPaise;
          acc.commissionPaise += e.commissionPaise;
          acc.refundAdjustPaise += e.refundAdjustPaise;
          acc.netProceedsPaise += e.netProceedsPaise;
          if (e.settledAt) acc.settledPaise += e.netProceedsPaise;
          else acc.pendingPaise += e.netProceedsPaise;
          return acc;
        },
        {
          grossPaise: 0,
          discountPaise: 0,
          commissionPaise: 0,
          refundAdjustPaise: 0,
          netProceedsPaise: 0,
          pendingPaise: 0,
          settledPaise: 0,
        }
      );

      sendSuccess(req, res, { summary, entries, isSimulatedSettlements: true });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: List settlement batches & eligible pending entries
settlementsRouter.get(
  "/admin/batches",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      const [batches, eligibleEntries] = await Promise.all([
        prisma.settlementBatch.findMany({
          orderBy: { createdAt: "desc" },
          include: {
            items: { include: { seller: { select: { id: true, storeName: true } } } },
          },
          take: 50,
        }),
        prisma.commissionEntry.findMany({
          where: {
            settledAt: null,
            netProceedsPaise: { gt: 0 },
            sellerOrderGroup: {
              status: "DELIVERED",
              order: {
                paymentStatus: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED"] },
                returnRequests: {
                  none: { status: { in: ["REQUESTED", "APPROVED", "RECEIVED", "REFUND_INITIATED"] } },
                },
              },
            },
          },
          include: { seller: { select: { id: true, storeName: true } } },
        }),
      ]);
      sendSuccess(req, res, { batches, eligibleEntries, isSimulated: true });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: Process simulated settlement batch atomically (prevents double-paying an entry)
settlementsRouter.post(
  "/admin/batches/process",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      const batch = await prisma.$transaction(async (tx) => {
        const eligible = await tx.commissionEntry.findMany({
          where: {
            settledAt: null,
            netProceedsPaise: { gt: 0 },
            sellerOrderGroup: {
              status: "DELIVERED",
              order: {
                paymentStatus: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED"] },
                returnRequests: {
                  none: { status: { in: ["REQUESTED", "APPROVED", "RECEIVED", "REFUND_INITIATED"] } },
                },
              },
            },
          },
        });

        if (eligible.length === 0) {
          throw new ConflictError("No eligible commission entries available for settlement.");
        }

        const now = new Date();
        const claimedEntries = [];
        for (const entry of eligible) {
          const claimed = await tx.commissionEntry.updateMany({
            where: { id: entry.id, settledAt: null },
            data: { settledAt: now },
          });
          if (claimed.count > 0) {
            claimedEntries.push(entry);
          }
        }

        if (claimedEntries.length === 0) {
          throw new ConflictError("Eligible entries were already settled concurrently.");
        }

        const totalPaise = claimedEntries.reduce((s, e) => s + e.netProceedsPaise, 0);
        const batchNumber = `SET-${Date.now().toString().slice(-6)}-${crypto
          .randomBytes(2)
          .toString("hex")
          .toUpperCase()}`;

        const createdBatch = await tx.settlementBatch.create({
          data: {
            batchNumber,
            status: "COMPLETED",
            totalPaise,
            isSimulated: true,
            processedById: req.user!.id,
            processedAt: now,
            items: {
              create: claimedEntries.map((e) => ({
                sellerId: e.sellerId,
                commissionEntryId: e.id,
                netAmountPaise: e.netProceedsPaise,
              })),
            },
          },
          include: { items: true },
        });

        await recordAuditLog(
          {
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: "SIMULATED_SETTLEMENT_PROCESSED",
            entityType: "SettlementBatch",
            entityId: createdBatch.id,
            metadata: { totalPaise, entryCount: claimedEntries.length },
            requestId: req.requestId,
          },
          tx
        );

        return createdBatch;
      });

      sendSuccess(req, res, { batch }, 201);
    } catch (err) {
      next(err);
    }
  }
);
