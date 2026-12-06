import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";
import { logger } from "./logger.js";

export async function enqueueOutboxEvent(
  eventType: string,
  aggregateType: string,
  aggregateId: string,
  payload: Prisma.InputJsonValue,
  tx?: Prisma.TransactionClient
): Promise<void> {
  const db = tx ?? prisma;
  await db.outboxEvent.create({
    data: {
      eventType,
      aggregateType,
      aggregateId,
      payload,
      status: "PENDING",
    },
  });
}

export async function processPendingOutboxEvents(limit = 25): Promise<number> {
  const now = new Date();
  const events = await prisma.outboxEvent.findMany({
    where: {
      status: "PENDING",
      nextRetryAt: { lte: now },
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  let processed = 0;
  for (const ev of events) {
    const claimed = await prisma.outboxEvent.updateMany({
      where: { id: ev.id, status: "PENDING" },
      data: { status: "PROCESSING" },
    });
    if (claimed.count === 0) continue;

    try {
      // Phase 1 durable outbox log/hook; Phase 2 Python consumers can subscribe or poll
      logger.debug({ eventType: ev.eventType, aggregateId: ev.aggregateId }, "Outbox event dispatched");
      await prisma.outboxEvent.update({
        where: { id: ev.id },
        data: { status: "PROCESSED", processedAt: new Date() },
      });
      processed += 1;
    } catch (err) {
      const nextAttempt = ev.attempts + 1;
      const backoffMs = Math.min(60_000, 1000 * Math.pow(2, nextAttempt));
      await prisma.outboxEvent.update({
        where: { id: ev.id },
        data: {
          status: nextAttempt >= 5 ? "FAILED" : "PENDING",
          attempts: nextAttempt,
          nextRetryAt: new Date(Date.now() + backoffMs),
          lastError: err instanceof Error ? err.message : String(err),
        },
      });
    }
  }

  return processed;
}
