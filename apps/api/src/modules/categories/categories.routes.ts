import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendSuccess } from "../../lib/response.js";
import { getCachedJson, invalidateCachePrefix, setCachedJson } from "../../lib/redis.js";
import { NotFoundError } from "../../lib/errors.js";

export const categoriesRouter = Router();

const categorySchema = z.object({
  name: z.string().min(2).max(80).trim(),
  slug: z.string().min(2).max(80).trim(),
  description: z.string().max(300).trim().optional(),
  parentId: z.string().nullable().optional(),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});

categoriesRouter.get("/", async (req, res, next) => {
  try {
    const includeInactive = req.query.all === "true";
    const cacheKey = `catalog:categories:${includeInactive ? "all" : "active"}`;
    const cached = await getCachedJson<{ categories: unknown[] }>(cacheKey);
    if (cached) {
      sendSuccess(req, res, cached);
      return;
    }

    const categories = await prisma.category.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        _count: { select: { products: { where: { status: "ACTIVE", deletedAt: null } } } },
      },
    });

    const payload = { categories };
    await setCachedJson(cacheKey, payload, 120);
    sendSuccess(req, res, payload);
  } catch (err) {
    next(err);
  }
});

categoriesRouter.post(
  "/",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  validateBody(categorySchema),
  async (req, res, next) => {
    try {
      const category = await prisma.category.create({ data: req.body });
      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { category }, 201);
    } catch (err) {
      next(err);
    }
  }
);

categoriesRouter.patch(
  "/:id",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  validateBody(categorySchema.partial()),
  async (req, res, next) => {
    try {
      const existing = await prisma.category.findUnique({ where: { id: String(req.params.id) } });
      if (!existing) throw new NotFoundError("Category not found.");
      const category = await prisma.category.update({
        where: { id: existing.id },
        data: req.body,
      });
      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { category });
    } catch (err) {
      next(err);
    }
  }
);
