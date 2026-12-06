"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Plus,
  Truck,
  Upload,
  ShoppingBag,
  Package,
  AlertTriangle,
  IndianRupee,
  Wallet,
  RotateCcw,
  CheckCircle2,
} from "lucide-react";
import { formatINR } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { MetricCard } from "@/components/ui/MetricCard";
import { MetricGridSkeleton } from "@/components/ui/Skeleton";
import { PageTransition } from "@/components/ui/Motion";
import { Button } from "@/components/ui/Button";

export default function SellerOverviewPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["seller", "overview"],
    queryFn: () =>
      apiRequest<{
        metrics: {
          sellerStatus: string;
          productsCount: number;
          activeProducts: number;
          outOfStockProducts: number;
          lowStockProducts: number;
          incomingQty: number;
          paidOrdersCount: number;
          awaitingFulfillmentCount: number;
          deliveredOrdersCount: number;
          grossSalesPaise: number;
          commissionPaise: number;
          refundAdjustPaise: number;
          netProceedsPaise: number;
          pendingSettlementPaise: number;
          openReturns: number;
        };
      }>("/reports/seller/overview"),
  });

  const m = data?.metrics;

  return (
    <PortalShell
      title="Seller Overview"
      subtitle="Monitor catalog health, inbound stock, orders, and settlements"
      allowedRoles={["SELLER"]}
      navItems={SELLER_NAV}
    >
      <PageTransition className="space-y-6">
        {m && m.sellerStatus !== "APPROVED" && (
          <div className="rounded-[16px] bg-amber-50 border border-amber-200 p-4 text-[14.5px] text-amber-900 flex flex-wrap items-center justify-between gap-3">
            <span>
              {m.sellerStatus === "PENDING"
                ? "Your seller application is under review. You can publish products and send stock once approved."
                : m.sellerStatus === "REJECTED"
                ? "Your seller application was not approved. Please review store details and contact support."
                : "Your seller account is currently suspended. Existing historical orders remain accessible."}
            </span>
            <Badge status={m.sellerStatus}>{m.sellerStatus}</Badge>
          </div>
        )}

        {/* Quick Actions */}
        <div className="flex flex-wrap gap-3">
          <Link href="/seller/products">
            <Button>
              <Plus className="h-4 w-4" /> Add Product
            </Button>
          </Link>
          <Link href="/seller/shipments">
            <Button variant="secondary">
              <Truck className="h-4 w-4" /> Send Stock to Warehouse
            </Button>
          </Link>
          <Link href="/seller/imports">
            <Button variant="outline">
              <Upload className="h-4 w-4" /> Bulk CSV Import
            </Button>
          </Link>
          <Link href="/seller/orders">
            <Button variant="outline">
              <ShoppingBag className="h-4 w-4" /> View Orders
            </Button>
          </Link>
        </div>

        {isLoading ? (
          <MetricGridSkeleton count={8} />
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard
                label="Active Products"
                value={`${m?.activeProducts ?? 0} / ${m?.productsCount ?? 0}`}
                hint="Published vs total listings"
                icon={Package}
                tone="brand"
              />
              <MetricCard
                label="Incoming Stock"
                value={(m?.incomingQty ?? 0).toLocaleString("en-IN")}
                hint="Units in transit or awaiting receipt"
                icon={Truck}
                tone="brand"
              />
              <MetricCard
                label="Low / Out of Stock"
                value={`${m?.lowStockProducts ?? 0} / ${m?.outOfStockProducts ?? 0}`}
                hint="Low stock vs zero available"
                icon={AlertTriangle}
                tone={(m?.outOfStockProducts ?? 0) > 0 ? "danger" : "warning"}
              />
              <MetricCard
                label="Open Returns"
                value={m?.openReturns ?? 0}
                hint="Awaiting review or inspection"
                icon={RotateCcw}
                tone="neutral"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard
                label="Paid Orders"
                value={m?.paidOrdersCount ?? 0}
                hint={`${m?.awaitingFulfillmentCount ?? 0} awaiting fulfillment · ${m?.deliveredOrdersCount ?? 0} delivered`}
                icon={CheckCircle2}
                tone="success"
                glass
              />
              <MetricCard
                label="Gross Sales"
                value={formatINR(m?.grossSalesPaise ?? 0)}
                hint="Before platform commission"
                icon={IndianRupee}
                tone="brand"
                glass
              />
              <MetricCard
                label="Net Earnings"
                value={formatINR(m?.netProceedsPaise ?? 0)}
                hint={`Commission: ${formatINR(m?.commissionPaise ?? 0)}`}
                icon={Wallet}
                tone="success"
                glass
              />
              <MetricCard
                label="Pending Settlements"
                value={formatINR(m?.pendingSettlementPaise ?? 0)}
                hint={`Refund adj: ${formatINR(m?.refundAdjustPaise ?? 0)}`}
                icon={Wallet}
                tone="warning"
                glass
              />
            </div>
          </div>
        )}
      </PageTransition>
    </PortalShell>
  );
}
