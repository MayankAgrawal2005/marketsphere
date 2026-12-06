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
        activeProducts,
        orders,
        refunds,
        openTickets,
      ] = await Promise.all([
        prisma.user.count({ where: { role: "CUSTOMER" } }),
        prisma.seller.count({ where: { status: "APPROVED" } }),
        prisma.seller.count({ where: { status: "PENDING" } }),
        prisma.product.count({ where: { status: "ACTIVE", deletedAt: null } }),
        prisma.order.findMany({
          where: { paymentStatus: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"] } },
          select: { totalPaise: true, discountPaise: true, status: true },
        }),
        prisma.refundRecord.aggregate({
          where: { status: "SUCCEEDED" },
          _sum: { amountPaise: true },
        }),
        prisma.supportTicket.count({ where: { status: { in: ["OPEN", "ASSIGNED", "ESCALATED"] } } }),
      ]);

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
          activeProducts,
          paidOrdersCount: orders.length,
          grossRevenuePaise,
          totalRefundedPaise,
          netRevenuePaise,
          totalCommissionPaise: commissionAgg._sum.commissionPaise ?? 0,
          openTickets,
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

      const [productsCount, orderGroups, commissionAgg, openReturns] = await Promise.all([
        prisma.product.count({ where: { sellerId: seller.id, deletedAt: null } }),
        prisma.sellerOrderGroup.findMany({
          where: { sellerId: seller.id, order: { paymentStatus: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED"] } } },
          select: { totalPaise: true, status: true },
        }),
        prisma.commissionEntry.aggregate({
          where: { sellerId: seller.id },
          _sum: { grossPaise: true, commissionPaise: true, netProceedsPaise: true, refundAdjustPaise: true },
        }),
        prisma.returnRequest.count({
          where: {
            status: { in: ["REQUESTED", "APPROVED"] },
            items: { some: { orderItem: { sellerOrderGroup: { sellerId: seller.id } } } },
          },
        }),
      ]);

      sendSuccess(req, res, {
        metrics: {
          sellerStatus: seller.status,
          productsCount,
          paidOrdersCount: orderGroups.length,
          grossSalesPaise: commissionAgg._sum.grossPaise ?? 0,
          commissionPaise: commissionAgg._sum.commissionPaise ?? 0,
          refundAdjustPaise: commissionAgg._sum.refundAdjustPaise ?? 0,
          netProceedsPaise: commissionAgg._sum.netProceedsPaise ?? 0,
          openReturns,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);
