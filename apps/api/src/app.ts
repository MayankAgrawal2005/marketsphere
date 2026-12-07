import path from "node:path";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import swaggerUi from "swagger-ui-express";
import { getEnv } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import { isRedisAvailable } from "./lib/redis.js";
import { requestIdMiddleware } from "./middleware/requestId.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { apiRateLimiter } from "./middleware/rateLimit.js";
import { openApiSpec } from "./docs/openapi.js";

import { authRouter } from "./modules/auth/auth.routes.js";
import { usersRouter } from "./modules/users/users.routes.js";
import { sellersRouter } from "./modules/sellers/sellers.routes.js";
import { categoriesRouter } from "./modules/categories/categories.routes.js";
import { catalogRouter } from "./modules/catalog/catalog.routes.js";
import { uploadsRouter } from "./modules/uploads/uploads.routes.js";
import { warehousesRouter } from "./modules/warehouses/warehouses.routes.js";
import { inventoryRouter } from "./modules/inventory/inventory.routes.js";
import { promotionsRouter } from "./modules/promotions/promotions.routes.js";
import { cartRouter } from "./modules/cart/cart.routes.js";
import { checkoutRouter } from "./modules/checkout/checkout.routes.js";
import { ordersRouter } from "./modules/orders/orders.routes.js";
import { paymentsRouter } from "./modules/payments/payments.routes.js";
import { shippingRouter } from "./modules/shipping/shipping.routes.js";
import { returnsRouter } from "./modules/returns/returns.routes.js";
import { refundsRouter } from "./modules/refunds/refunds.routes.js";
import { reviewsRouter } from "./modules/reviews/reviews.routes.js";
import { settlementsRouter } from "./modules/settlements/settlements.routes.js";
import { supportRouter } from "./modules/support/support.routes.js";
import { reportsRouter } from "./modules/reports/reports.routes.js";
import { auditRouter } from "./modules/audit/audit.routes.js";
import { importsRouter } from "./modules/imports/imports.routes.js";
import { recommendationsRouter } from "./modules/recommendations/recommendations.routes.js";
import { inboundRouter } from "./modules/inbound/inbound.routes.js";

export function createApp() {
  const app = express();
  const env = getEnv();

  app.set("trust proxy", env.TRUST_PROXY_HOPS);
  app.use(requestIdMiddleware);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );
  app.use(
    cors({
      origin: env.FRONTEND_URL,
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(
    express.json({
      limit: "2mb",
      verify: (req, _res, buf) => {
        (req as express.Request).rawBody = buf;
      },
    })
  );
  app.use(apiRateLimiter);

  // Serve locally stored product images in development/test
  app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads")));

  // Operational health & metrics endpoints
  app.get("/health/live", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  app.get("/health/ready", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        status: "ready",
        database: "ok",
        redis: isRedisAvailable() ? "ok" : "fallback",
      });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });

  app.get("/metrics", (_req, res) => {
    const mem = process.memoryUsage();
    res.json({
      uptimeSeconds: Math.round(process.uptime()),
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
    });
  });

  // OpenAPI documentation
  app.get("/api/v1/openapi.json", (_req, res) => {
    res.json(openApiSpec);
  });
  app.use("/api/v1/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Domain API routes under /api/v1
  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/users", usersRouter);
  app.use("/api/v1/sellers", sellersRouter);
  app.use("/api/v1/categories", categoriesRouter);
  app.use("/api/v1/catalog", catalogRouter);
  app.use("/api/v1/uploads", uploadsRouter);
  app.use("/api/v1/warehouses", warehousesRouter);
  app.use("/api/v1/inventory", inventoryRouter);
  app.use("/api/v1/promotions", promotionsRouter);
  app.use("/api/v1/cart", cartRouter);
  app.use("/api/v1/checkout", checkoutRouter);
  app.use("/api/v1/orders", ordersRouter);
  app.use("/api/v1/payments", paymentsRouter);
  app.use("/api/v1/shipping", shippingRouter);
  app.use("/api/v1/returns", returnsRouter);
  app.use("/api/v1/refunds", refundsRouter);
  app.use("/api/v1/reviews", reviewsRouter);
  app.use("/api/v1/settlements", settlementsRouter);
  app.use("/api/v1/support", supportRouter);
  app.use("/api/v1/reports", reportsRouter);
  app.use("/api/v1/audit", auditRouter);
  app.use("/api/v1/imports", importsRouter);
  app.use("/api/v1/recommendations", recommendationsRouter);
  app.use("/api/v1/inbound", inboundRouter);

  app.use(errorHandler);
  return app;
}
