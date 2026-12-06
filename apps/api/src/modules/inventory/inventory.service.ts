import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../lib/errors.js";
import { invalidateCachePrefix } from "../../lib/redis.js";

interface LockedBalanceRow {
  id: string;
  variantId: string;
  warehouseId: string;
  sellerId: string;
  onHandQty: number;
  reservedQty: number;
  committedQty: number;
  quarantinedQty: number;
}

/**
 * Reclaims expired ACTIVE reservations safely inside a transaction (or standalone).
 * Ensures idempotent release even if a scheduled cleanup job was delayed.
 */
export async function reclaimExpiredReservations(
  tx: Prisma.TransactionClient,
  variantIds?: string[]
): Promise<number> {
  const now = new Date();
  const expired = await tx.stockReservation.findMany({
    where: {
      status: "ACTIVE",
      expiresAt: { lte: now },
      ...(variantIds && variantIds.length > 0 ? { variantId: { in: variantIds } } : {}),
    },
    include: { allocations: true },
  });

  let reclaimed = 0;
  for (const resv of expired) {
    const updated = await tx.stockReservation.updateMany({
      where: { id: resv.id, status: "ACTIVE" },
      data: { status: "EXPIRED" },
    });
    if (updated.count === 0) continue;

    for (const alloc of resv.allocations) {
      await tx.$executeRaw`
        UPDATE "InventoryBalance"
        SET "reservedQty" = GREATEST(0, "reservedQty" - ${alloc.quantity}),
            "updatedAt" = NOW()
        WHERE "variantId" = ${resv.variantId}
          AND "warehouseId" = ${alloc.warehouseId}
      `;
      await tx.stockMovement.create({
        data: {
          variantId: resv.variantId,
          warehouseId: alloc.warehouseId,
          movementType: "RELEASE",
          quantityDelta: alloc.quantity,
          referenceType: "Order",
          referenceId: resv.orderId,
          reason: "Reservation expired and reclaimed",
          idempotencyKey: `expire-rel-${resv.id}-${alloc.warehouseId}`,
        },
      });
    }
    reclaimed += 1;
  }

  return reclaimed;
}

export async function runReservationExpirySweep(): Promise<number> {
  const count = await prisma.$transaction(async (tx) => {
    const reclaimed = await reclaimExpiredReservations(tx);
    if (reclaimed > 0) {
      // Cancel pending-payment orders whose reservations expired
      await tx.order.updateMany({
        where: {
          status: "PENDING_PAYMENT",
          reservationExpiresAt: { lte: new Date() },
        },
        data: { status: "CANCELLED", cancelledAt: new Date() },
      });
    }
    return reclaimed;
  });
  if (count > 0) {
    await invalidateCachePrefix("catalog:");
  }
  return count;
}

/**
 * Atomically reserves stock across eligible warehouses using PostgreSQL row locking
 * (SELECT ... FOR UPDATE) in deterministic variantId/warehouseId order.
 */
export async function reserveStockForOrder(
  tx: Prisma.TransactionClient,
  orderId: string,
  items: { variantId: string; quantity: number; productName?: string }[],
  expiresAt: Date,
  actorId?: string
): Promise<void> {
  // Deterministic ordering prevents deadlocks under concurrent multi-item checkouts
  const sortedItems = [...items].sort((a, b) => a.variantId.localeCompare(b.variantId));
  const variantIds = sortedItems.map((i) => i.variantId);

  // Reclaim any expired reservations for these variants first
  await reclaimExpiredReservations(tx, variantIds);

  for (const item of sortedItems) {
    const rows = await tx.$queryRaw<LockedBalanceRow[]>`
      SELECT "id", "variantId", "warehouseId", "sellerId", "onHandQty", "reservedQty", "committedQty", "quarantinedQty"
      FROM "InventoryBalance"
      WHERE "variantId" = ${item.variantId}
      ORDER BY "warehouseId" ASC
      FOR UPDATE
    `;

    const totalAvailable = rows.reduce(
      (sum, r) => sum + Math.max(0, r.onHandQty - r.reservedQty - r.committedQty),
      0
    );

    if (totalAvailable < item.quantity) {
      if (totalAvailable === 0) {
        throw new ConflictError(
          item.productName
            ? `${item.productName} is currently out of stock.`
            : "This item is currently out of stock.",
          "OUT_OF_STOCK"
        );
      }
      throw new ConflictError(
        `Only ${totalAvailable} ${totalAvailable === 1 ? "item is" : "items are"} available.`,
        "INSUFFICIENT_STOCK"
      );
    }

    // Allocate across warehouses (preferring warehouses with more available stock)
    const ranked = [...rows].sort(
      (a, b) =>
        b.onHandQty - b.reservedQty - b.committedQty - (a.onHandQty - a.reservedQty - a.committedQty) ||
        a.warehouseId.localeCompare(b.warehouseId)
    );

    const reservation = await tx.stockReservation.create({
      data: {
        orderId,
        variantId: item.variantId,
        quantity: item.quantity,
        status: "ACTIVE",
        expiresAt,
      },
    });

    let remaining = item.quantity;
    for (const row of ranked) {
      if (remaining <= 0) break;
      const avail = Math.max(0, row.onHandQty - row.reservedQty - row.committedQty);
      if (avail <= 0) continue;

      const allocQty = Math.min(remaining, avail);
      const updated = await tx.$executeRaw`
        UPDATE "InventoryBalance"
        SET "reservedQty" = "reservedQty" + ${allocQty},
            "updatedAt" = NOW()
        WHERE "id" = ${row.id}
          AND ("onHandQty" - "reservedQty" - "committedQty") >= ${allocQty}
      `;

      if (updated === 0) {
        throw new ConflictError("This item is currently out of stock.", "INSUFFICIENT_STOCK");
      }

      await tx.reservationAllocation.create({
        data: {
          reservationId: reservation.id,
          warehouseId: row.warehouseId,
          quantity: allocQty,
        },
      });

      await tx.stockMovement.create({
        data: {
          variantId: item.variantId,
          warehouseId: row.warehouseId,
          movementType: "RESERVATION",
          quantityDelta: -allocQty,
          referenceType: "Order",
          referenceId: orderId,
          reason: "Checkout inventory reservation",
          actorId: actorId ?? null,
          idempotencyKey: `resv-${orderId}-${item.variantId}-${row.warehouseId}`,
        },
      });

      remaining -= allocQty;
    }

    if (remaining > 0) {
      throw new ConflictError("This item is currently out of stock.", "INSUFFICIENT_STOCK");
    }
  }
}

export async function commitReservationsForOrder(
  tx: Prisma.TransactionClient,
  orderId: string,
  actorId?: string
): Promise<void> {
  const reservations = await tx.stockReservation.findMany({
    where: { orderId, status: "ACTIVE" },
    include: { allocations: true },
  });

  for (const resv of reservations) {
    const updated = await tx.stockReservation.updateMany({
      where: { id: resv.id, status: "ACTIVE" },
      data: { status: "COMMITTED" },
    });
    if (updated.count === 0) continue;

    for (const alloc of resv.allocations) {
      await tx.$executeRaw`
        UPDATE "InventoryBalance"
        SET "reservedQty" = GREATEST(0, "reservedQty" - ${alloc.quantity}),
            "committedQty" = "committedQty" + ${alloc.quantity},
            "updatedAt" = NOW()
        WHERE "variantId" = ${resv.variantId}
          AND "warehouseId" = ${alloc.warehouseId}
      `;
      await tx.stockMovement.create({
        data: {
          variantId: resv.variantId,
          warehouseId: alloc.warehouseId,
          movementType: "COMMITMENT",
          quantityDelta: 0,
          referenceType: "Order",
          referenceId: orderId,
          reason: "Payment verified; reservation committed",
          actorId: actorId ?? null,
          idempotencyKey: `commit-${resv.id}-${alloc.warehouseId}`,
        },
      });
    }
  }
}

export async function releaseReservationsForOrder(
  tx: Prisma.TransactionClient,
  orderId: string,
  reason: string,
  actorId?: string
): Promise<void> {
  const reservations = await tx.stockReservation.findMany({
    where: { orderId, status: "ACTIVE" },
    include: { allocations: true },
  });

  for (const resv of reservations) {
    const updated = await tx.stockReservation.updateMany({
      where: { id: resv.id, status: "ACTIVE" },
      data: { status: "RELEASED" },
    });
    if (updated.count === 0) continue;

    for (const alloc of resv.allocations) {
      await tx.$executeRaw`
        UPDATE "InventoryBalance"
        SET "reservedQty" = GREATEST(0, "reservedQty" - ${alloc.quantity}),
            "updatedAt" = NOW()
        WHERE "variantId" = ${resv.variantId}
          AND "warehouseId" = ${alloc.warehouseId}
      `;
      await tx.stockMovement.create({
        data: {
          variantId: resv.variantId,
          warehouseId: alloc.warehouseId,
          movementType: "RELEASE",
          quantityDelta: alloc.quantity,
          referenceType: "Order",
          referenceId: orderId,
          reason,
          actorId: actorId ?? null,
          idempotencyKey: `release-${resv.id}-${alloc.warehouseId}`,
        },
      });
    }
  }
}

export async function recordStockMovementAndAdjustBalance(input: {
  variantId: string;
  warehouseId: string;
  movementType: "RECEIPT" | "ADJUSTMENT" | "QUARANTINE";
  quantity: number;
  reason: string;
  actorId: string;
  idempotencyKey?: string;
}) {
  if (input.quantity === 0) {
    throw new BadRequestError("Quantity delta cannot be zero.");
  }

  const variant = await prisma.productVariant.findUnique({
    where: { id: input.variantId },
    include: { product: true },
  });
  if (!variant) throw new NotFoundError("Variant not found.");

  const warehouse = await prisma.warehouse.findUnique({ where: { id: input.warehouseId } });
  if (!warehouse) throw new NotFoundError("Warehouse not found.");

  const result = await prisma.$transaction(async (tx) => {
    if (input.idempotencyKey) {
      const existing = await tx.stockMovement.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
      });
      if (existing) return existing;
    }

    const balance = await tx.inventoryBalance.upsert({
      where: {
        variantId_warehouseId: { variantId: variant.id, warehouseId: warehouse.id },
      },
      create: {
        variantId: variant.id,
        warehouseId: warehouse.id,
        sellerId: variant.product.sellerId,
        onHandQty: 0,
        reservedQty: 0,
        committedQty: 0,
        quarantinedQty: 0,
      },
      update: {},
    });

    if (input.movementType === "RECEIPT") {
      if (input.quantity <= 0) throw new BadRequestError("Receipt quantity must be positive.");
      await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: { onHandQty: { increment: input.quantity } },
      });
    } else if (input.movementType === "QUARANTINE") {
      if (input.quantity <= 0) throw new BadRequestError("Quarantine quantity must be positive.");
      const available = balance.onHandQty - balance.reservedQty - balance.committedQty;
      if (available < input.quantity) {
        throw new ConflictError("Insufficient available stock to quarantine.");
      }
      await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: {
          onHandQty: { decrement: input.quantity },
          quarantinedQty: { increment: input.quantity },
        },
      });
    } else {
      // ADJUSTMENT (can be positive or negative)
      const nextOnHand = balance.onHandQty + input.quantity;
      if (nextOnHand < balance.reservedQty + balance.committedQty) {
        throw new ConflictError(
          "Cannot reduce on-hand stock below reserved and committed quantities."
        );
      }
      await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: { onHandQty: nextOnHand },
      });
    }

    return tx.stockMovement.create({
      data: {
        variantId: variant.id,
        warehouseId: warehouse.id,
        movementType: input.movementType,
        quantityDelta: input.quantity,
        referenceType: "ManualOperation",
        referenceId: warehouse.id,
        reason: input.reason,
        actorId: input.actorId,
        idempotencyKey: input.idempotencyKey,
      },
    });
  });

  await invalidateCachePrefix("catalog:");
  return result;
}
