import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";

export interface AuditInput {
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Prisma.InputJsonValue;
  requestId?: string;
  ipAddress?: string;
}

export async function recordAuditLog(
  input: AuditInput,
  tx?: Prisma.TransactionClient
): Promise<void> {
  const db = tx ?? prisma;
  await db.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      actorRole: input.actorRole ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: input.metadata,
      requestId: input.requestId,
      ipAddress: input.ipAddress,
    },
  });
}
