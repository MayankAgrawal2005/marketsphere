import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { optionalAuth } from "../../middleware/auth.js";
import { sendSuccess } from "../../lib/response.js";
import { callPythonEngine } from "../../lib/pythonClient.js";

export const recommendationsRouter = Router();

interface PythonRecResponse {
  items: { productId: string; score: number; reason: string }[];
  mode: "personalized" | "similar" | "popular";
}

recommendationsRouter.get("/", optionalAuth, async (req, res, next) => {
  try {
    const limit = Math.min(16, Math.max(1, Number(req.query.limit) || 8));
    const anchorProductId =
      typeof req.query.productId === "string" ? req.query.productId : undefined;
    const guestToken = req.header("x-guest-cart-token") ?? undefined;

    const products = await prisma.product.findMany({
      where: {
        status: "ACTIVE",
        deletedAt: null,
        seller: { status: "APPROVED", user: { isActive: true } },
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        seller: { select: { id: true, storeName: true, slug: true } },
        images: { orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }], take: 1 },
        variants: {
          where: { isActive: true, deletedAt: null },
          orderBy: { pricePaise: "asc" },
          include: {
            inventoryBalances: { select: { onHandQty: true, reservedQty: true, committedQty: true } },
          },
        },
        _count: { select: { activitySignals: true } },
      },
      take: 80,
    });

    const mapped = products.map((p) => {
      const totalAvailableQty = p.variants.reduce(
        (sum, v) =>
          sum +
          v.inventoryBalances.reduce(
            (s, b) => s + Math.max(0, b.onHandQty - b.reservedQty - b.committedQty),
            0
          ),
        0
      );
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        avgRating: p.avgRating,
        reviewCount: p.reviewCount,
        minPricePaise: p.variants[0]?.pricePaise ?? 0,
        compareAtPaise: p.variants[0]?.compareAtPaise ?? null,
        totalAvailableQty,
        category: p.category,
        seller: p.seller,
        images: p.images,
        signalCount: p._count.activitySignals,
      };
    });

    const productById = new Map(mapped.map((p) => [p.id, p]));
    const anchorProduct = anchorProductId ? productById.get(anchorProductId) : undefined;

    const signals =
      req.user?.id || guestToken
        ? await prisma.userActivitySignal.findMany({
            where: req.user?.id ? { userId: req.user.id } : { sessionKey: guestToken },
            orderBy: { createdAt: "desc" },
            take: 30,
            include: { product: { select: { categoryId: true } } },
          })
        : [];

    const nowMs = Date.now();
    let mode: "personalized" | "similar" | "popular" = "popular";
    let rankedIds: { productId: string; reason: string }[] = [];

    try {
      const pyRes = await callPythonEngine<PythonRecResponse>("/v1/recommendations/score", {
        candidates: mapped.map((p) => ({
          productId: p.id,
          categoryId: p.category.id,
          sellerId: p.seller.id,
          avgRating: p.avgRating,
          reviewCount: p.reviewCount,
          totalViews: p.signalCount,
          totalPurchases: p.reviewCount,
          inStock: p.totalAvailableQty > 0,
        })),
        userSignals: signals.map((s) => ({
          productId: s.productId,
          categoryId: s.product.categoryId,
          signalType: s.signalType,
          ageHours: Math.max(0, (nowMs - s.createdAt.getTime()) / 3_600_000),
        })),
        anchorProductId: anchorProductId ?? null,
        anchorCategoryId: anchorProduct?.category.id ?? null,
        limit,
      });
      mode = pyRes.mode;
      rankedIds = pyRes.items.map((i) => ({ productId: i.productId, reason: i.reason }));
    } catch {
      // Deterministic DB popular fallback if Python service is unavailable
      rankedIds = mapped
        .filter((p) => p.totalAvailableQty > 0 && p.id !== anchorProductId)
        .sort((a, b) => b.reviewCount - a.reviewCount || b.avgRating - a.avgRating)
        .slice(0, limit)
        .map((p) => ({ productId: p.id, reason: "Popular on MarketSphere" }));
    }

    const items = rankedIds
      .map((r) => {
        const prod = productById.get(r.productId);
        return prod ? { ...prod, recommendationReason: r.reason } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    sendSuccess(req, res, { mode, items });
  } catch (err) {
    next(err);
  }
});
