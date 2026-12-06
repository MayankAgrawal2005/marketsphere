import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendPaginated, sendSuccess } from "../../lib/response.js";
import { recordAuditLog } from "../../lib/audit.js";
import { enqueueOutboxEvent } from "../../lib/outbox.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";

export const usersRouter = Router();

const addressSchema = z.object({
  fullName: z.string().min(2).max(100).trim(),
  phone: z.string().min(7).max(20).trim(),
  line1: z.string().min(3).max(200).trim(),
  line2: z.string().max(200).trim().optional(),
  city: z.string().min(2).max(100).trim(),
  state: z.string().min(2).max(100).trim(),
  postalCode: z.string().min(4).max(12).trim(),
  country: z.string().min(2).max(60).default("India"),
  isDefault: z.boolean().optional().default(false),
});

const updateProfileSchema = z.object({
  fullName: z.string().min(2).max(100).trim().optional(),
  phone: z.string().min(7).max(20).trim().optional(),
});

const createStaffSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(100).trim(),
  phone: z.string().min(7).max(20).trim().optional(),
  role: z.enum(["WAREHOUSE_OPERATOR", "SUPPORT_AGENT", "MARKETPLACE_ADMIN"]),
  warehouseIds: z.array(z.string()).optional(),
});

// Profile update (explicitly prevents role or privilege escalation)
usersRouter.patch("/me", requireAuth, validateBody(updateProfileSchema), async (req, res, next) => {
  try {
    const updated = await prisma.user.update({
      where: { id: req.user!.id },
      data: {
        ...(req.body.fullName !== undefined ? { fullName: req.body.fullName } : {}),
        ...(req.body.phone !== undefined ? { phone: req.body.phone } : {}),
      },
      select: { id: true, email: true, fullName: true, phone: true, role: true },
    });
    sendSuccess(req, res, { user: updated });
  } catch (err) {
    next(err);
  }
});

// Saved Addresses
usersRouter.get("/me/addresses", requireAuth, async (req, res, next) => {
  try {
    const addresses = await prisma.address.findMany({
      where: { userId: req.user!.id },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
    sendSuccess(req, res, { addresses });
  } catch (err) {
    next(err);
  }
});

usersRouter.post("/me/addresses", requireAuth, validateBody(addressSchema), async (req, res, next) => {
  try {
    const address = await prisma.$transaction(async (tx) => {
      if (req.body.isDefault) {
        await tx.address.updateMany({
          where: { userId: req.user!.id },
          data: { isDefault: false },
        });
      }
      return tx.address.create({
        data: {
          ...req.body,
          userId: req.user!.id,
        },
      });
    });
    sendSuccess(req, res, { address }, 201);
  } catch (err) {
    next(err);
  }
});

usersRouter.patch("/me/addresses/:id", requireAuth, validateBody(addressSchema.partial()), async (req, res, next) => {
  try {
    const existing = await prisma.address.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) throw new NotFoundError("Address not found.");
    if (existing.userId !== req.user!.id) throw new ForbiddenError();

    const address = await prisma.$transaction(async (tx) => {
      if (req.body.isDefault) {
        await tx.address.updateMany({
          where: { userId: req.user!.id },
          data: { isDefault: false },
        });
      }
      return tx.address.update({
        where: { id: existing.id },
        data: req.body,
      });
    });
    sendSuccess(req, res, { address });
  } catch (err) {
    next(err);
  }
});

usersRouter.delete("/me/addresses/:id", requireAuth, async (req, res, next) => {
  try {
    const existing = await prisma.address.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) throw new NotFoundError("Address not found.");
    if (existing.userId !== req.user!.id) throw new ForbiddenError();
    await prisma.address.delete({ where: { id: existing.id } });
    sendSuccess(req, res, { deleted: true });
  } catch (err) {
    next(err);
  }
});

// Notifications
usersRouter.get("/me/notifications", requireAuth, async (req, res, next) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    sendSuccess(req, res, { notifications });
  } catch (err) {
    next(err);
  }
});

usersRouter.post("/me/notifications/:id/read", requireAuth, async (req, res, next) => {
  try {
    const existing = await prisma.notification.findUnique({ where: { id: String(req.params.id) } });
    if (!existing || existing.userId !== req.user!.id) throw new NotFoundError();
    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: { readAt: new Date() },
    });
    sendSuccess(req, res, { notification: updated });
  } catch (err) {
    next(err);
  }
});

// Admin: List users / staff / customers
usersRouter.get("/", requireAuth, requireRoles("MARKETPLACE_ADMIN"), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const role = typeof req.query.role === "string" ? req.query.role : undefined;
    const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;

    const where = {
      ...(role ? { role: role as never } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          role: true,
          isActive: true,
          createdAt: true,
          warehouseAssignments: {
            select: { warehouse: { select: { id: true, code: true, name: true } } },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    sendPaginated(req, res, items, page, limit, total);
  } catch (err) {
    next(err);
  }
});

// Admin: Create staff account
usersRouter.post(
  "/staff",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  validateBody(createStaffSchema),
  async (req, res, next) => {
    try {
      const existing = await prisma.user.findUnique({ where: { email: req.body.email } });
      if (existing) throw new ConflictError("An account with this email already exists.");

      const passwordHash = await bcrypt.hash(req.body.password, 10);
      const user = await prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            email: req.body.email,
            passwordHash,
            fullName: req.body.fullName,
            phone: req.body.phone,
            role: req.body.role,
            isActive: true,
          },
          select: { id: true, email: true, fullName: true, role: true, isActive: true },
        });

        if (req.body.role === "WAREHOUSE_OPERATOR" && req.body.warehouseIds?.length) {
          for (const warehouseId of req.body.warehouseIds) {
            await tx.warehouseOperatorAssignment.create({
              data: { warehouseId, userId: created.id },
            });
          }
        }

        await recordAuditLog(
          {
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: "STAFF_CREATED",
            entityType: "User",
            entityId: created.id,
            metadata: { role: req.body.role },
            requestId: req.requestId,
          },
          tx
        );

        await enqueueOutboxEvent(
          "EMAIL_STAFF_WELCOME",
          "User",
          created.id,
          { email: created.email, fullName: created.fullName, role: created.role },
          tx
        );

        return created;
      });

      sendSuccess(req, res, { user }, 201);
    } catch (err) {
      next(err);
    }
  }
);

// Admin: Activate / deactivate user
usersRouter.patch(
  "/:id/status",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  validateBody(z.object({ isActive: z.boolean() })),
  async (req, res, next) => {
    try {
      const target = await prisma.user.findUnique({ where: { id: String(req.params.id) } });
      if (!target) throw new NotFoundError("User not found.");
      if (target.id === req.user!.id && !req.body.isActive) {
        throw new ForbiddenError("You cannot deactivate your own admin account.");
      }

      const updated = await prisma.$transaction(async (tx) => {
        const u = await tx.user.update({
          where: { id: target.id },
          data: { isActive: req.body.isActive },
          select: { id: true, email: true, fullName: true, role: true, isActive: true },
        });
        if (!req.body.isActive) {
          await tx.refreshToken.updateMany({
            where: { userId: target.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
        await recordAuditLog(
          {
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: req.body.isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED",
            entityType: "User",
            entityId: target.id,
            requestId: req.requestId,
          },
          tx
        );
        return u;
      });

      sendSuccess(req, res, { user: updated });
    } catch (err) {
      next(err);
    }
  }
);
