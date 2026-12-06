import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendPaginated, sendSuccess } from "../../lib/response.js";
import { recordAuditLog } from "../../lib/audit.js";
import { enqueueOutboxEvent } from "../../lib/outbox.js";
import { ForbiddenError, NotFoundError } from "../../lib/errors.js";

export const sellersRouter = Router();

// Public: List approved active sellers
sellersRouter.get("/", async (req, res, next) => {
  try {
    const sellers = await prisma.seller.findMany({
      where: { status: "APPROVED", user: { isActive: true } },
      select: {
        id: true,
        storeName: true,
        slug: true,
        description: true,
        createdAt: true,
        _count: { select: { products: { where: { status: "ACTIVE", deletedAt: null } } } },
      },
      orderBy: { storeName: "asc" },
    });
    sendSuccess(req, res, { sellers });
  } catch (err) {
    next(err);
  }
});

// Public: Seller storefront by slug
sellersRouter.get("/store/:slug", async (req, res, next) => {
  try {
    const seller = await prisma.seller.findUnique({
      where: { slug: String(req.params.slug) },
      select: {
        id: true,
        storeName: true,
        slug: true,
        description: true,
        status: true,
        createdAt: true,
      },
    });
    if (!seller || seller.status !== "APPROVED") {
      throw new NotFoundError("Seller store not found.");
    }
    sendSuccess(req, res, { seller });
  } catch (err) {
    next(err);
  }
});

// Seller: Own store profile and application history
sellersRouter.get("/me", requireAuth, requireRoles("SELLER"), async (req, res, next) => {
  try {
    const seller = await prisma.seller.findUnique({
      where: { userId: req.user!.id },
      include: {
        applications: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!seller) throw new NotFoundError("Seller profile not found.");
    sendSuccess(req, res, { seller });
  } catch (err) {
    next(err);
  }
});

const updateStoreSchema = z.object({
  storeName: z.string().min(2).max(100).trim().optional(),
  description: z.string().min(10).max(1000).trim().optional(),
  contactPhone: z.string().min(7).max(20).trim().optional(),
  businessAddress: z.string().min(5).max(300).trim().optional(),
});

sellersRouter.patch(
  "/me",
  requireAuth,
  requireRoles("SELLER"),
  validateBody(updateStoreSchema),
  async (req, res, next) => {
    try {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
      if (!seller) throw new NotFoundError("Seller profile not found.");

      const updated = await prisma.seller.update({
        where: { id: seller.id },
        data: req.body,
      });
      sendSuccess(req, res, { seller: updated });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: List all sellers & applications
sellersRouter.get("/admin/list", requireAuth, requireRoles("MARKETPLACE_ADMIN"), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const status = typeof req.query.status === "string" ? req.query.status : undefined;

    const where = status ? { status: status as never } : {};
    const [items, total] = await Promise.all([
      prisma.seller.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, email: true, fullName: true, isActive: true } },
          applications: { orderBy: { createdAt: "desc" }, take: 3 },
        },
      }),
      prisma.seller.count({ where }),
    ]);
    sendPaginated(req, res, items, page, limit, total);
  } catch (err) {
    next(err);
  }
});

// Admin: Approve, reject, or suspend seller
sellersRouter.patch(
  "/admin/:id/status",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  validateBody(
    z.object({
      status: z.enum(["APPROVED", "REJECTED", "SUSPENDED"]),
      reason: z.string().max(500).optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const seller = await prisma.seller.findUnique({ where: { id: String(req.params.id) } });
      if (!seller) throw new NotFoundError("Seller not found.");

      const updated = await prisma.$transaction(async (tx) => {
        const s = await tx.seller.update({
          where: { id: seller.id },
          data: { status: req.body.status },
        });

        await tx.sellerApplication.updateMany({
          where: { sellerId: seller.id, status: "PENDING" },
          data: {
            status: req.body.status,
            decisionReason: req.body.reason ?? null,
            reviewedById: req.user!.id,
            reviewedAt: new Date(),
          },
        });

        if (req.body.status === "SUSPENDED") {
          await tx.product.updateMany({
            where: { sellerId: seller.id, status: "ACTIVE" },
            data: { status: "SUSPENDED", moderationReason: req.body.reason ?? "Seller suspended" },
          });
        }

        await tx.notification.create({
          data: {
            userId: seller.userId,
            type: "SELLER_STATUS",
            title: `Seller account ${req.body.status.toLowerCase()}`,
            message: req.body.reason
              ? `Your store status is now ${req.body.status}. Note: ${req.body.reason}`
              : `Your store status is now ${req.body.status}.`,
            link: "/seller",
          },
        });

        await enqueueOutboxEvent(
          "EMAIL_SELLER_STATUS",
          "Seller",
          seller.id,
          {
            email: seller.contactEmail,
            storeName: seller.storeName,
            status: req.body.status,
            reason: req.body.reason ?? null,
          },
          tx
        );

        await recordAuditLog(
          {
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: `SELLER_${req.body.status}`,
            entityType: "Seller",
            entityId: seller.id,
            metadata: { reason: req.body.reason },
            requestId: req.requestId,
          },
          tx
        );

        return s;
      });

      sendSuccess(req, res, { seller: updated });
    } catch (err) {
      next(err);
    }
  }
);

export function assertApprovedSeller(status: string): void {
  if (status !== "APPROVED") {
    throw new ForbiddenError("Your seller account must be approved before publishing or selling.");
  }
}
