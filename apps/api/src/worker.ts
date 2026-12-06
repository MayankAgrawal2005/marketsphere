import { Worker, Queue } from "bullmq";
import { getEnv } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { prisma } from "./lib/prisma.js";
import { processPendingOutboxEvents } from "./lib/outbox.js";
import { runReservationExpirySweep } from "./modules/inventory/inventory.service.js";
import { invalidateCachePrefix } from "./lib/redis.js";

const QUEUE_NAME = "marketsphere-background-jobs";

async function recoverStaleOutboxLeases() {
  // Recover events stuck in PROCESSING if a worker crashed mid-flight (> 2 minutes ago)
  const staleBefore = new Date(Date.now() - 2 * 60 * 1000);
  const recovered = await prisma.outboxEvent.updateMany({
    where: { status: "PROCESSING", nextRetryAt: { lte: staleBefore } },
    data: { status: "PENDING" },
  });
  if (recovered.count > 0) {
    logger.warn({ recovered: recovered.count }, "Recovered stale outbox leases");
  }
}

async function runMaintenanceCycle() {
  await recoverStaleOutboxLeases();
  const expiredCount = await runReservationExpirySweep();
  const outboxCount = await processPendingOutboxEvents(30);
  if (expiredCount > 0) {
    await invalidateCachePrefix("catalog:");
  }
  return { expiredCount, outboxCount };
}

async function main() {
  const env = getEnv();
  const connection = { url: env.REDIS_URL };

  const queue = new Queue(QUEUE_NAME, { connection });
  await queue.upsertJobScheduler(
    "marketsphere-periodic-maintenance",
    { every: 15_000 },
    {
      name: "periodic-maintenance",
      opts: { removeOnComplete: true, removeOnFail: 50 },
    }
  );

  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      if (job.name === "periodic-maintenance") {
        return runMaintenanceCycle();
      }
      return { ok: true };
    },
    { connection, concurrency: 2 }
  );

  worker.on("failed", (job, err) => {
    logger.error({ jobId: job?.id, err: err.message }, "Background worker job failed");
  });

  logger.info({ queue: QUEUE_NAME }, "MarketSphere background worker started");

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down MarketSphere worker gracefully");
    await worker.close();
    await queue.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err) => {
  logger.error({ err: err instanceof Error ? err.message : String(err) }, "Worker startup failed");
  process.exit(1);
});
