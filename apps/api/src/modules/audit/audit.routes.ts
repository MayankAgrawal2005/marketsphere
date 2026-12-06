import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { sendPaginated } from "../../lib/response.js";

export const auditRouter = Router();

auditRouter.get(
  "/",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
      const [items, total] = await Promise.all([
        prisma.auditLog.findMany({
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { createdAt: "desc" },
          include: { actor: { select: { id: true, fullName: true, email: true, role: true } } },
        }),
        prisma.auditLog.count(),
      ]);
      sendPaginated(req, res, items, page, limit, total);
    } catch (err) {
      next(err);
    }
  }
);
