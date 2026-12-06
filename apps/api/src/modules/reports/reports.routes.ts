import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { sendSuccess } from "../../lib/response.js";
import { ForbiddenError } from "../../lib/errors.js";

export const reportsRouter = Router();

reportsRouter.get(
  "/admin/overview",
  requireAuth,
  requireRoles("MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      const [
        totalCustomers,
        totalSellers,
        pendingSellers,
        suspendedSellers,
        totalProducts,
        activeProducts,
        orders,
        pendingFulfillmentCount,
        refunds,
        openTickets,
        pendingReturns,
        pendingSettlementAgg,
        balances,
      ] = await Promise.all([
        prisma.user.count({ where: { role: "CUSTOMER" } }),
        prisma.seller.count({ where: { status: "APPROVED" } }),
        prisma.seller.count({ where: { status: "PENDING" } }),
        prisma.seller.count({ where: { status: "SUSPENDED" } }),
        prisma.product.count({ where: { deletedAt: null } }),
        prisma.product.count({ where: { status: "ACTIVE", deletedAt: null } }),
        prisma.order.findMany({
          where: { paymentStatus: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"] } },
          select: { totalPaise: true, discountPaise: true, status: true },
        }),
        prisma.sellerOrderGroup.count({
          where: {
            status: { in: ["CONFIRMED", "PROCESSING", "PARTIALLY_SHIPPED"] },
            order: { paymentStatus: "SUCCEEDED" },
          },
        }),
        prisma.refundRecord.aggregate({
          where: { status: "SUCCEEDED" },
          _sum: { amountPaise: true },
        }),
        prisma.supportTicket.count({ where: { status: { in: ["OPEN", "ASSIGNED", "ESCALATED"] } } }),
        prisma.returnRequest.count({ where: { status: { in: ["REQUESTED", "APPROVED"] } } }),
        prisma.commissionEntry.aggregate({
          where: { settledAt: null },
          _sum: { netProceedsPaise: true },
        }),
        prisma.product.findMany({
          where: { status: "ACTIVE", deletedAt: null },
          select: {
            id: true,
            variants: {
              where: { isActive: true, deletedAt: null },
              select: {
                inventoryBalances: {
                  select: { onHandQty: true, reservedQty: true, committedQty: true },
                },
              },
            },
          },
        }),
      ]);

      const outOfStockProducts = balances.filter((p) => {
        const avail = p.variants.reduce(
          (s, v) =>
            s +
            v.inventoryBalances.reduce(
              (bs, b) => bs + Math.max(0, b.onHandQty - b.reservedQty - b.committedQty),
              0
            ),
          0
        );
        return avail === 0;
      }).length;

      const grossRevenuePaise = orders.reduce((s, o) => s + o.totalPaise, 0);
      const totalRefundedPaise = refunds._sum.amountPaise ?? 0;
      const netRevenuePaise = Math.max(0, grossRevenuePaise - totalRefundedPaise);

      const commissionAgg = await prisma.commissionEntry.aggregate({
        _sum: { commissionPaise: true, netProceedsPaise: true },
      });

      sendSuccess(req, res, {
        metrics: {
          totalCustomers,
          totalSellers,
          pendingSellers,
          suspendedSellers,
          totalProducts,
          activeProducts,
          outOfStockProducts,
          paidOrdersCount: orders.length,
          pendingFulfillmentCount,
          grossRevenuePaise,
          totalRefundedPaise,
          netRevenuePaise,
          totalCommissionPaise: commissionAgg._sum.commissionPaise ?? 0,
          pendingSettlementPaise: pendingSettlementAgg._sum.netProceedsPaise ?? 0,
          openTickets,
          pendingReturns,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

reportsRouter.get(
  "/seller/overview",
  requireAuth,
  requireRoles("SELLER"),
  async (req, res, next) => {
    try {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
      if (!seller) throw new ForbiddenError();

      const [products, orderGroups, commissionAgg, pendingSettAgg, openReturns, inboundItems] =
        await Promise.all([
          prisma.product.findMany({
            where: { sellerId: seller.id, deletedAt: null },
            select: {
              id: true,
              status: true,
              variants: {
                where: { deletedAt: null },
                select: {
                  inventoryBalances: {
                    select: { onHandQty: true, reservedQty: true, committedQty: true },
                  },
                },
              },
            },
          }),
          prisma.sellerOrderGroup.findMany({
            where: {
              sellerId: seller.id,
              order: { paymentStatus: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED"] } },
            },
            select: { totalPaise: true, status: true },
          }),
          prisma.commissionEntry.aggregate({
            where: { sellerId: seller.id },
            _sum: {
              grossPaise: true,
              commissionPaise: true,
              netProceedsPaise: true,
              refundAdjustPaise: true,
            },
          }),
          prisma.commissionEntry.aggregate({
            where: { sellerId: seller.id, settledAt: null },
            _sum: { netProceedsPaise: true },
          }),
          prisma.returnRequest.count({
            where: {
              status: { in: ["REQUESTED", "APPROVED"] },
              items: { some: { orderItem: { sellerOrderGroup: { sellerId: seller.id } } } },
            },
          }),
          prisma.inboundShipmentItem.findMany({
            where: {
              inboundShipment: {
                sellerId: seller.id,
                status: { in: ["APPROVED", "IN_TRANSIT", "RECEIVING", "PARTIALLY_RECEIVED"] },
              },
            },
            select: { expectedQty: true, receivedQty: true },
          }),
        ]);

      let activeProducts = 0;
      let outOfStockProducts = 0;
      let lowStockProducts = 0;
      for (const p of products) {
        if (p.status === "ACTIVE") activeProducts += 1;
        const avail = p.variants.reduce(
          (s, v) =>
            s +
            v.inventoryBalances.reduce(
              (bs, b) => bs + Math.max(0, b.onHandQty - b.reservedQty - b.committedQty),
              0
            ),
          0
        );
        if (avail === 0) outOfStockProducts += 1;
        else if (avail <= 5) lowStockProducts += 1;
      }

      const incomingQty = inboundItems.reduce(
        (s, i) => s + Math.max(0, i.expectedQty - i.receivedQty),
        0
      );
      const awaitingFulfillmentCount = orderGroups.filter((g) =>
        ["CONFIRMED", "PROCESSING", "PARTIALLY_SHIPPED"].includes(g.status)
      ).length;
      const deliveredOrdersCount = orderGroups.filter((g) => g.status === "DELIVERED").length;

      sendSuccess(req, res, {
        metrics: {
          sellerStatus: seller.status,
          productsCount: products.length,
          activeProducts,
          outOfStockProducts,
          lowStockProducts,
          incomingQty,
          paidOrdersCount: orderGroups.length,
          awaitingFulfillmentCount,
          deliveredOrdersCount,
          grossSalesPaise: commissionAgg._sum.grossPaise ?? 0,
          commissionPaise: commissionAgg._sum.commissionPaise ?? 0,
          refundAdjustPaise: commissionAgg._sum.refundAdjustPaise ?? 0,
          netProceedsPaise: commissionAgg._sum.netProceedsPaise ?? 0,
          pendingSettlementPaise: pendingSettAgg._sum.netProceedsPaise ?? 0,
          openReturns,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

reportsRouter.get(
  "/warehouse/overview",
  requireAuth,
  requireRoles("WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      const assigned =
        req.user!.role === "WAREHOUSE_OPERATOR"
          ? (
              await prisma.warehouseOperatorAssignment.findMany({
                where: { userId: req.user!.id },
                select: { warehouseId: true },
              })
            ).map((a) => a.warehouseId)
          : null;

      const whFilter = assigned ? { warehouseId: { in: assigned } } : {};

      const [pendingInbound, awaitingReceipt, balances, shipments, pendingReturns] =
        await Promise.all([
          prisma.inboundShipment.count({ where: { ...whFilter, status: "REQUESTED" } }),
          prisma.inboundShipment.count({
            where: { ...whFilter, status: { in: ["APPROVED", "IN_TRANSIT", "PARTIALLY_RECEIVED"] } },
          }),
          prisma.inventoryBalance.findMany({
            where: whFilter,
            select: { onHandQty: true, reservedQty: true, committedQty: true },
          }),
          prisma.shipment.findMany({
            where: whFilter,
            select: { status: true },
          }),
          prisma.returnRequest.count({ where: { status: "APPROVED" } }),
        ]);

      const lowStockSkus = balances.filter(
        (b) => b.onHandQty - b.reservedQty - b.committedQty <= 5
      ).length;
      const totalReservedUnits = balances.reduce((s, b) => s + b.reservedQty, 0);

      sendSuccess(req, res, {
        metrics: {
          pendingInbound,
          awaitingReceipt,
          lowStockSkus,
          totalReservedUnits,
          awaitingPick: shipments.filter((s) => s.status === "CLAIMED").length,
          awaitingPack: shipments.filter((s) => s.status === "PICKED").length,
          awaitingDispatch: shipments.filter((s) => s.status === "PACKED").length,
          pendingReturns,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);
