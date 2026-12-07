import crypto from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendPaginated, sendSuccess } from "../../lib/response.js";
import { recordAuditLog } from "../../lib/audit.js";
import { sendTransactionalEmail } from "../notifications/email.service.js";
import {
  buildStaffInvitationTemplate,
  buildStaffRecoveryTemplate,
} from "../notifications/email.templates.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../lib/errors.js";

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
  fullName: z.string().min(2).max(100).trim(),
  phone: z.string().min(7).max(20).trim().optional(),
  role: z.enum(["WAREHOUSE_OPERATOR", "SUPPORT_AGENT", "MARKETPLACE_ADMIN"]),
  warehouseIds: z.array(z.string()).optional(),
});

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function computeInvitationStatus(user: {
  isActive: boolean;
  activationPending: boolean;
  staffInvitations?: { expiresAt: Date; acceptedAt: Date | null; revokedAt: Date | null }[];
}): "ACTIVE" | "PENDING_ACTIVATION" | "INVITATION_EXPIRED" | "DEACTIVATED" {
  if (user.isActive && !user.activationPending) return "ACTIVE";
  if (user.activationPending) {
    const latest = user.staffInvitations?.[0];
    if (!latest || latest.revokedAt || latest.expiresAt <= new Date()) {
      return "INVITATION_EXPIRED";
    }
    return "PENDING_ACTIVATION";
  }
  return "DEACTIVATED";
}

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
          activationPending: true,
          createdAt: true,
          warehouseAssignments: {
            select: { warehouse: { select: { id: true, code: true, name: true } } },
          },
          staffInvitations: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { id: true, expiresAt: true, acceptedAt: true, revokedAt: true, createdAt: true },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    const enriched = items.map((u) => ({
      ...u,
      invitationStatus: computeInvitationStatus(u),
    }));

    sendPaginated(req, res, enriched, page, limit, total);
  } catch (err) {
    next(err);
  }
});

// Admin: Create staff account & send activation invitation (never sends plaintext passwords)
usersRouter.post(
  "/staff",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  validateBody(createStaffSchema),
  async (req, res, next) => {
    try {
      const existing = await prisma.user.findUnique({ where: { email: req.body.email } });
      if (existing) throw new ConflictError("An account with this email already exists.");

      if (
        req.body.role === "WAREHOUSE_OPERATOR" &&
        (!req.body.warehouseIds || req.body.warehouseIds.length === 0)
      ) {
        throw new BadRequestError("Please assign at least one warehouse for a warehouse operator.");
      }

      const env = getEnv();
      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + env.STAFF_INVITE_EXPIRES_HOURS * 3600 * 1000);
      const unguessableHash = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 12);

      const { created, warehouseNames } = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: req.body.email,
            passwordHash: unguessableHash,
            fullName: req.body.fullName,
            phone: req.body.phone,
            role: req.body.role,
            isActive: false,
            activationPending: true,
          },
          select: {
            id: true,
            email: true,
            fullName: true,
            role: true,
            isActive: true,
            activationPending: true,
          },
        });

        const assignedNames: string[] = [];
        if (req.body.role === "WAREHOUSE_OPERATOR" && req.body.warehouseIds?.length) {
          const warehouses = await tx.warehouse.findMany({
            where: { id: { in: req.body.warehouseIds } },
            select: { id: true, name: true, code: true },
          });
          for (const w of warehouses) {
            await tx.warehouseOperatorAssignment.create({
              data: { warehouseId: w.id, userId: user.id },
            });
            assignedNames.push(`${w.name} (${w.code})`);
          }
        }

        const invite = await tx.staffInvitation.create({
          data: {
            userId: user.id,
            tokenHash,
            expiresAt,
            createdById: req.user!.id,
          },
        });

        await recordAuditLog(
          {
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: "STAFF_INVITED",
            entityType: "User",
            entityId: user.id,
            metadata: { role: req.body.role, invitationId: invite.id },
            requestId: req.requestId,
          },
          tx
        );

        return { created: user, warehouseNames: assignedNames };
      });

      const activationUrl = `${env.FRONTEND_URL.replace(/\/$/, "")}/activate-account?token=${encodeURIComponent(
        rawToken
      )}`;
      const tpl = buildStaffInvitationTemplate({
        fullName: created.fullName,
        role: created.role,
        warehouseNames,
        activationUrl,
        expiresHours: env.STAFF_INVITE_EXPIRES_HOURS,
      });
      const emailRes = await sendTransactionalEmail({
        dedupeKey: `staff-invite:${created.id}:${tokenHash.slice(0, 16)}`,
        to: created.email,
        templateName: "STAFF_INVITATION",
        ...tpl,
      });

      sendSuccess(
        req,
        res,
        {
          user: { ...created, invitationStatus: "PENDING_ACTIVATION" },
          emailStatus: emailRes.status,
        },
        201
      );
    } catch (err) {
      next(err);
    }
  }
);

// Admin: Resend staff invitation (invalidates previous unused tokens)
usersRouter.post(
  "/staff/:id/resend-invitation",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      const target = await prisma.user.findUnique({
        where: { id: String(req.params.id) },
        include: {
          warehouseAssignments: { include: { warehouse: { select: { name: true, code: true } } } },
        },
      });
      if (!target) throw new NotFoundError("Staff user not found.");
      if (target.role === "CUSTOMER" || target.role === "SELLER") {
        throw new BadRequestError("Invitations apply only to internal staff accounts.");
      }
      if (target.isActive && !target.activationPending) {
        throw new ConflictError("This staff account is already active. Use password recovery instead.");
      }

      const env = getEnv();
      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + env.STAFF_INVITE_EXPIRES_HOURS * 3600 * 1000);

      await prisma.$transaction(async (tx) => {
        await tx.staffInvitation.updateMany({
          where: { userId: target.id, acceptedAt: null, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.user.update({
          where: { id: target.id },
          data: { isActive: false, activationPending: true },
        });
        await tx.staffInvitation.create({
          data: {
            userId: target.id,
            tokenHash,
            expiresAt,
            createdById: req.user!.id,
          },
        });
        await recordAuditLog(
          {
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: "STAFF_INVITATION_RESENT",
            entityType: "User",
            entityId: target.id,
            requestId: req.requestId,
          },
          tx
        );
      });

      const activationUrl = `${env.FRONTEND_URL.replace(/\/$/, "")}/activate-account?token=${encodeURIComponent(
        rawToken
      )}`;
      const tpl = buildStaffInvitationTemplate({
        fullName: target.fullName,
        role: target.role,
        warehouseNames: target.warehouseAssignments.map(
          (w) => `${w.warehouse.name} (${w.warehouse.code})`
        ),
        activationUrl,
        expiresHours: env.STAFF_INVITE_EXPIRES_HOURS,
      });
      const emailRes = await sendTransactionalEmail({
        dedupeKey: `staff-invite:${target.id}:${tokenHash.slice(0, 16)}`,
        to: target.email,
        templateName: "STAFF_INVITATION",
        ...tpl,
      });

      sendSuccess(req, res, {
        invitationStatus: "PENDING_ACTIVATION",
        emailStatus: emailRes.status,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: Revoke pending staff invitation
usersRouter.post(
  "/staff/:id/revoke-invitation",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      const target = await prisma.user.findUnique({ where: { id: String(req.params.id) } });
      if (!target) throw new NotFoundError("Staff user not found.");

      await prisma.$transaction(async (tx) => {
        await tx.staffInvitation.updateMany({
          where: { userId: target.id, acceptedAt: null, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.user.update({
          where: { id: target.id },
          data: { activationPending: false, isActive: false },
        });
        await recordAuditLog(
          {
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: "STAFF_INVITATION_REVOKED",
            entityType: "User",
            entityId: target.id,
            requestId: req.requestId,
          },
          tx
        );
      });

      sendSuccess(req, res, { revoked: true });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: Send password setup / recovery link to an existing staff account
usersRouter.post(
  "/staff/:id/send-recovery",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      const target = await prisma.user.findUnique({ where: { id: String(req.params.id) } });
      if (!target) throw new NotFoundError("Staff user not found.");
      if (target.role === "CUSTOMER" || target.role === "SELLER") {
        throw new BadRequestError("Use customer/seller password reset instead.");
      }

      const env = getEnv();
      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 24 * 3600 * 1000);

      await prisma.$transaction(async (tx) => {
        await tx.passwordResetToken.create({
          data: {
            userId: target.id,
            tokenHash,
            expiresAt,
          },
        });
        await recordAuditLog(
          {
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: "STAFF_RECOVERY_SENT",
            entityType: "User",
            entityId: target.id,
            requestId: req.requestId,
          },
          tx
        );
      });

      const resetUrl = `${env.FRONTEND_URL.replace(/\/$/, "")}/login?resetToken=${encodeURIComponent(
        rawToken
      )}`;
      const tpl = buildStaffRecoveryTemplate({
        fullName: target.fullName,
        role: target.role,
        resetUrl,
      });
      const emailRes = await sendTransactionalEmail({
        dedupeKey: `staff-recovery:${target.id}:${tokenHash.slice(0, 16)}`,
        to: target.email,
        templateName: "STAFF_RECOVERY",
        ...tpl,
      });

      sendSuccess(req, res, { sent: emailRes.status === "SENT", emailStatus: emailRes.status });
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
