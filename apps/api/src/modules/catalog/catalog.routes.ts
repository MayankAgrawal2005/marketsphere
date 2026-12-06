import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { optionalAuth, requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendPaginated, sendSuccess } from "../../lib/response.js";
import { getCachedJson, invalidateCachePrefix, setCachedJson } from "../../lib/redis.js";
import { recordAuditLog } from "../../lib/audit.js";
import { ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { assertApprovedSeller } from "../sellers/sellers.routes.js";

export const catalogRouter = Router();

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

const createProductSchema = z.object({
  categoryId: z.string().min(1),
  name: z.string().min(2).max(160).trim(),
  brand: z.string().max(100).trim().optional(),
  description: z.string().min(10).max(4000).trim(),
  specifications: z.record(z.string()).optional(),
  attributes: z.record(z.string()).optional(),
  status: z.enum(["DRAFT", "ACTIVE", "INACTIVE"]).default("DRAFT"),
  variants: z
    .array(
      z.object({
        sku: z.string().min(2).max(64).trim(),
        title: z.string().min(1).max(100).trim(),
        size: z.string().max(40).trim().optional(),
        color: z.string().max(40).trim().optional(),
        pricePaise: z.number().int().positive(),
        compareAtPaise: z.number().int().positive().nullable().optional(),
      })
    )
    .min(1)
    .optional(),
});

const updateProductSchema = z.object({
  categoryId: z.string().min(1).optional(),
  name: z.string().min(2).max(160).trim().optional(),
  brand: z.string().max(100).trim().nullable().optional(),
  description: z.string().min(10).max(4000).trim().optional(),
  specifications: z.record(z.string()).nullable().optional(),
  attributes: z.record(z.string()).nullable().optional(),
  status: z.enum(["DRAFT", "ACTIVE", "INACTIVE"]).optional(),
});

const variantSchema = z.object({
  sku: z.string().min(2).max(64).trim(),
  title: z.string().min(1).max(100).trim(),
  size: z.string().max(40).trim().optional(),
  color: z.string().max(40).trim().optional(),
  pricePaise: z.number().int().positive(),
  compareAtPaise: z.number().int().positive().nullable().optional(),
  isActive: z.boolean().default(true),
});

function computeVariantAvailableQty(
  balances: { onHandQty: number; reservedQty: number; committedQty: number }[]
): number {
  return balances.reduce(
    (sum, b) => sum + Math.max(0, b.onHandQty - b.reservedQty - b.committedQty),
    0
  );
}

// Public: Product listing with search, filters, sorting, pagination
catalogRouter.get("/products", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(48, Math.max(1, Number(req.query.limit) || 12));
    const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;
    const categorySlug = typeof req.query.category === "string" ? req.query.category.trim() : undefined;
    const sellerSlug = typeof req.query.seller === "string" ? req.query.seller.trim() : undefined;
    const minPricePaise = req.query.minPrice ? Number(req.query.minPrice) : undefined;
    const maxPricePaise = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;
    const minRating = req.query.minRating ? Number(req.query.minRating) : undefined;
    const inStockOnly = req.query.inStock === "true";
    const sort = typeof req.query.sort === "string" ? req.query.sort : "popular";

    const cacheKey = `catalog:list:${JSON.stringify({
      page,
      limit,
      search,
      categorySlug,
      sellerSlug,
      minPricePaise,
      maxPricePaise,
      minRating,
      inStockOnly,
      sort,
    })}`;
    const cached = await getCachedJson<{ items: unknown[]; total: number }>(cacheKey);
    if (cached) {
      sendPaginated(req, res, cached.items, page, limit, cached.total);
      return;
    }

    const where: Prisma.ProductWhereInput = {
      status: "ACTIVE",
      deletedAt: null,
      seller: { status: "APPROVED", user: { isActive: true } },
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { description: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
      ...(categorySlug ? { category: { slug: categorySlug } } : {}),
      ...(sellerSlug ? { seller: { slug: sellerSlug, status: "APPROVED" } } : {}),
      ...(minRating ? { avgRating: { gte: minRating } } : {}),
      ...(minPricePaise || maxPricePaise
        ? {
            variants: {
              some: {
                isActive: true,
                deletedAt: null,
                ...(minPricePaise ? { pricePaise: { gte: minPricePaise } } : {}),
                ...(maxPricePaise ? { pricePaise: { lte: maxPricePaise } } : {}),
              },
            },
          }
        : {}),
    };

    const orderBy: Prisma.ProductOrderByWithRelationInput =
      sort === "newest"
        ? { createdAt: "desc" }
        : sort === "rating"
        ? { avgRating: "desc" }
        : { reviewCount: "desc" };

    const allProducts = await prisma.product.findMany({
      where,
      orderBy,
      include: {
        category: { select: { id: true, name: true, slug: true } },
        seller: { select: { id: true, storeName: true, slug: true } },
        images: { orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }], take: 2 },
        variants: {
          where: { isActive: true, deletedAt: null },
          orderBy: { pricePaise: "asc" },
          include: {
            inventoryBalances: {
              select: { onHandQty: true, reservedQty: true, committedQty: true },
            },
          },
        },
      },
    });

    const mapped = allProducts
      .map((p) => {
        const variants = p.variants.map((v) => {
          const availableQty = computeVariantAvailableQty(v.inventoryBalances);
          return {
            id: v.id,
            sku: v.sku,
            title: v.title,
            size: v.size,
            color: v.color,
            pricePaise: v.pricePaise,
            compareAtPaise: v.compareAtPaise,
            availableQty,
          };
        });
        const totalAvailableQty = variants.reduce((s, v) => s + v.availableQty, 0);
        const minPrice = variants[0]?.pricePaise ?? 0;
        return {
          id: p.id,
          name: p.name,
          slug: p.slug,
          description: p.description,
          avgRating: p.avgRating,
          reviewCount: p.reviewCount,
          category: p.category,
          seller: p.seller,
          images: p.images,
          variants,
          minPricePaise: minPrice,
          compareAtPaise: variants[0]?.compareAtPaise ?? null,
          totalAvailableQty,
        };
      })
      .filter((p) => (inStockOnly ? p.totalAvailableQty > 0 : true));

    if (sort === "price_asc") {
      mapped.sort((a, b) => a.minPricePaise - b.minPricePaise);
    } else if (sort === "price_desc") {
      mapped.sort((a, b) => b.minPricePaise - a.minPricePaise);
    }

    const total = mapped.length;
    const items = mapped.slice((page - 1) * limit, page * limit);

    await setCachedJson(cacheKey, { items, total }, 30);
    sendPaginated(req, res, items, page, limit, total);
  } catch (err) {
    next(err);
  }
});

// Public: Product details by slug or id
catalogRouter.get("/products/:slugOrId", optionalAuth, async (req, res, next) => {
  try {
    const param = String(req.params.slugOrId);
    const product = await prisma.product.findFirst({
      where: {
        OR: [{ slug: param }, { id: param }],
        deletedAt: null,
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        seller: { select: { id: true, storeName: true, slug: true, description: true, status: true } },
        images: { orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }] },
        variants: {
          where: { isActive: true, deletedAt: null },
          orderBy: { pricePaise: "asc" },
          include: {
            inventoryBalances: {
              select: { warehouseId: true, onHandQty: true, reservedQty: true, committedQty: true },
            },
          },
        },
        reviews: {
          where: { status: "APPROVED" },
          orderBy: { createdAt: "desc" },
          take: 20,
          include: {
            customer: { select: { id: true, fullName: true } },
          },
        },
      },
    });

    if (!product || product.status !== "ACTIVE" || product.seller.status !== "APPROVED") {
      throw new NotFoundError("Product not found.");
    }

    // Record view signal for future Phase 2 recommendation engine
    await prisma.userActivitySignal.create({
      data: {
        userId: req.user?.id ?? null,
        sessionKey: req.header("x-guest-cart-token") ?? null,
        productId: product.id,
        signalType: "VIEW",
      },
    });

    const variants = product.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      title: v.title,
      size: v.size,
      color: v.color,
      pricePaise: v.pricePaise,
      compareAtPaise: v.compareAtPaise,
      availableQty: computeVariantAvailableQty(v.inventoryBalances),
    }));

    sendSuccess(req, res, {
      product: {
        ...product,
        variants,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Seller: List own products (including drafts/inactive)
catalogRouter.get(
  "/seller/products",
  requireAuth,
  requireRoles("SELLER"),
  async (req, res, next) => {
    try {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
      if (!seller) throw new NotFoundError("Seller profile not found.");

      const products = await prisma.product.findMany({
        where: { sellerId: seller.id, deletedAt: null },
        orderBy: { updatedAt: "desc" },
        include: {
          category: { select: { id: true, name: true } },
          images: { orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }] },
          variants: {
            where: { deletedAt: null },
            include: {
              inventoryBalances: true,
              inboundItems: {
                where: {
                  inboundShipment: {
                    status: { in: ["APPROVED", "IN_TRANSIT", "RECEIVING", "PARTIALLY_RECEIVED"] },
                  },
                },
                select: { expectedQty: true, receivedQty: true },
              },
            },
          },
        },
      });
      sendSuccess(req, res, { products });
    } catch (err) {
      next(err);
    }
  }
);

// Seller: Create product
catalogRouter.post(
  "/seller/products",
  requireAuth,
  requireRoles("SELLER"),
  validateBody(createProductSchema),
  async (req, res, next) => {
    try {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
      if (!seller) throw new NotFoundError("Seller profile not found.");
      assertApprovedSeller(seller.status);

      const baseSlug = slugify(req.body.name) || "product";
      const slug = `${baseSlug}-${crypto.randomBytes(3).toString("hex")}`;

      const product = await prisma.product.create({
        data: {
          sellerId: seller.id,
          categoryId: req.body.categoryId,
          name: req.body.name,
          brand: req.body.brand ?? null,
          slug,
          description: req.body.description,
          specifications: req.body.specifications ?? undefined,
          attributes: req.body.attributes ?? undefined,
          status: req.body.status,
          variants: req.body.variants
            ? {
                create: req.body.variants.map((v: z.infer<typeof variantSchema>) => ({
                  sku: v.sku,
                  title: v.title,
                  size: v.size,
                  color: v.color,
                  pricePaise: v.pricePaise,
                  compareAtPaise: v.compareAtPaise ?? null,
                })),
              }
            : undefined,
        },
        include: { variants: true, images: true, category: true },
      });

      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { product }, 201);
    } catch (err) {
      next(err);
    }
  }
);

// Seller: Update own product
catalogRouter.patch(
  "/seller/products/:id",
  requireAuth,
  requireRoles("SELLER"),
  validateBody(updateProductSchema),
  async (req, res, next) => {
    try {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
      if (!seller) throw new NotFoundError("Seller profile not found.");

      const existing = await prisma.product.findUnique({ where: { id: String(req.params.id) } });
      if (!existing || existing.deletedAt) throw new NotFoundError("Product not found.");
      if (existing.sellerId !== seller.id) throw new ForbiddenError("You can only edit your own products.");
      if (req.body.status === "ACTIVE") {
        assertApprovedSeller(seller.status);
      }

      const product = await prisma.product.update({
        where: { id: existing.id },
        data: req.body,
        include: { variants: true, images: true, category: true },
      });

      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { product });
    } catch (err) {
      next(err);
    }
  }
);

// Seller: Soft delete / archive product (preserves historical order references)
catalogRouter.delete(
  "/seller/products/:id",
  requireAuth,
  requireRoles("SELLER"),
  async (req, res, next) => {
    try {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
      if (!seller) throw new NotFoundError("Seller profile not found.");
      const existing = await prisma.product.findUnique({ where: { id: String(req.params.id) } });
      if (!existing || existing.deletedAt) throw new NotFoundError("Product not found.");
      if (existing.sellerId !== seller.id) throw new ForbiddenError();

      await prisma.product.update({
        where: { id: existing.id },
        data: { status: "ARCHIVED", deletedAt: new Date() },
      });
      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { archived: true });
    } catch (err) {
      next(err);
    }
  }
);

// Seller: Add or update variant
catalogRouter.post(
  "/seller/products/:id/variants",
  requireAuth,
  requireRoles("SELLER"),
  validateBody(variantSchema),
  async (req, res, next) => {
    try {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
      if (!seller) throw new NotFoundError("Seller profile not found.");
      assertApprovedSeller(seller.status);

      const product = await prisma.product.findUnique({ where: { id: String(req.params.id) } });
      if (!product || product.deletedAt) throw new NotFoundError("Product not found.");
      if (product.sellerId !== seller.id) throw new ForbiddenError();

      const variant = await prisma.productVariant.create({
        data: {
          productId: product.id,
          sku: req.body.sku,
          title: req.body.title,
          size: req.body.size,
          color: req.body.color,
          pricePaise: req.body.pricePaise,
          compareAtPaise: req.body.compareAtPaise ?? null,
          isActive: req.body.isActive,
        },
      });
      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { variant }, 201);
    } catch (err) {
      next(err);
    }
  }
);

catalogRouter.patch(
  "/seller/variants/:variantId",
  requireAuth,
  requireRoles("SELLER"),
  validateBody(variantSchema.partial()),
  async (req, res, next) => {
    try {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
      if (!seller) throw new NotFoundError("Seller profile not found.");
      const existing = await prisma.productVariant.findUnique({
        where: { id: String(req.params.variantId) },
        include: { product: true },
      });
      if (!existing || existing.deletedAt) throw new NotFoundError("Variant not found.");
      if (existing.product.sellerId !== seller.id) throw new ForbiddenError();

      const variant = await prisma.productVariant.update({
        where: { id: existing.id },
        data: req.body,
      });
      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { variant });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: Moderate products
catalogRouter.get(
  "/admin/products",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      const products = await prisma.product.findMany({
        where: { deletedAt: null },
        orderBy: { updatedAt: "desc" },
        include: {
          seller: { select: { id: true, storeName: true } },
          category: { select: { id: true, name: true } },
          images: { take: 1, orderBy: { isCover: "desc" } },
          variants: { where: { deletedAt: null }, take: 3 },
        },
        take: 100,
      });
      sendSuccess(req, res, { products });
    } catch (err) {
      next(err);
    }
  }
);

catalogRouter.patch(
  "/admin/products/:id/moderate",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  validateBody(
    z.object({
      status: z.enum(["ACTIVE", "SUSPENDED", "INACTIVE"]),
      reason: z.string().max(400).optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const existing = await prisma.product.findUnique({ where: { id: String(req.params.id) } });
      if (!existing) throw new NotFoundError("Product not found.");

      const updated = await prisma.product.update({
        where: { id: existing.id },
        data: {
          status: req.body.status,
          moderationReason: req.body.reason ?? null,
        },
      });
      await recordAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: `PRODUCT_MODERATED_${req.body.status}`,
        entityType: "Product",
        entityId: existing.id,
        metadata: { reason: req.body.reason },
        requestId: req.requestId,
      });
      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { product: updated });
    } catch (err) {
      next(err);
    }
  }
);
