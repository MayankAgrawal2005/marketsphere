import { createApp } from "./app.js";
import { getEnv } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { prisma } from "./lib/prisma.js";
import { closeRedis, getRedis } from "./lib/redis.js";
import { processPendingOutboxEvents } from "./lib/outbox.js";
import { runReservationExpirySweep } from "./modules/inventory/inventory.service.js";

const env = getEnv();
const app = createApp();

// Initialize optional Redis connection
getRedis();

const server = app.listen(env.PORT, "0.0.0.0", () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, "MarketSphere API server listening");
});

// Startup recovery sweep (handles Render Free wake-up recovery)
setTimeout(() => {
  void runReservationExpirySweep().catch((err) => {
    logger.warn({ err: err instanceof Error ? err.message : String(err) }, "Startup reservation sweep error");
  });
  void processPendingOutboxEvents(20).catch((err) => {
    logger.warn({ err: err instanceof Error ? err.message : String(err) }, "Startup outbox sweep error");
  });
}, 2_000).unref();

// Background sweepers (reservation expiry & durable outbox)
const sweepInterval = setInterval(() => {
  void runReservationExpirySweep().catch((err) => {
    logger.warn({ err: err instanceof Error ? err.message : String(err) }, "Reservation sweep error");
  });
  void processPendingOutboxEvents().catch((err) => {
    logger.warn({ err: err instanceof Error ? err.message : String(err) }, "Outbox sweep error");
  });
}, 30_000);

async function shutdown(signal: string) {
  logger.info({ signal }, "Shutting down MarketSphere API gracefully");
  clearInterval(sweepInterval);
  server.close(async () => {
    await prisma.$disconnect();
    await closeRedis();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
