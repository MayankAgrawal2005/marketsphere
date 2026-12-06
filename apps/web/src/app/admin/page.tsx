"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  IndianRupee,
  Wallet,
  Store,
  Users,
  Package,
  AlertTriangle,
  Headphones,
  RotateCcw,
  UserCog,
  ShoppingBag,
} from "lucide-react";
import { formatINR } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, ADMIN_NAV } from "@/components/ui/PortalShell";
import { MetricCard } from "@/components/ui/MetricCard";
import { MetricGridSkeleton } from "@/components/ui/Skeleton";
import { Button } from "@/components/ui/Button";
import { PageTransition } from "@/components/ui/Motion";

export default function AdminDashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: () =>
      apiRequest<{
        metrics: {
          totalCustomers: number;
          totalSellers: number;
          pendingSellers: number;
          suspendedSellers: number;
          totalProducts: number;
          activeProducts: number;
          outOfStockProducts: number;
          paidOrdersCount: number;
          pendingFulfillmentCount: number;
          grossRevenuePaise: number;
          totalRefundedPaise: number;
          netRevenuePaise: number;
          totalCommissionPaise: number;
          pendingSettlementPaise: number;
          openTickets: number;
          pendingReturns: number;
        };
      }>("/reports/admin/overview"),
  });

  const m = data?.metrics;

  return (
    <PortalShell
      title="Admin Console"
      subtitle="Marketplace governance, approvals, operations, and financial oversight"
      allowedRoles={["MARKETPLACE_ADMIN"]}
      navItems={ADMIN_NAV}
    >
      <PageTransition className="space-y-6">
        <div className="flex flex-wrap gap-3">
          <Link href="/admin/sellers">
            <Button>
              <Store className="h-4 w-4" /> Review Seller Applications
            </Button>
          </Link>
          <Link href="/admin/staff">
            <Button variant="outline">
              <UserCog className="h-4 w-4" /> Manage Staff
            </Button>
          </Link>
          <Link href="/admin/orders">
            <Button variant="outline">
              <ShoppingBag className="h-4 w-4" /> Orders & Payments
            </Button>
          </Link>
          <Link href="/admin/settlements">
            <Button variant="outline">
              <Wallet className="h-4 w-4" /> Process Settlements
            </Button>
          </Link>
        </div>

        {isLoading ? (
          <MetricGridSkeleton count={8} />
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard
                label="Net Revenue"
                value={formatINR(m?.netRevenuePaise ?? 0)}
                hint={`Gross: ${formatINR(m?.grossRevenuePaise ?? 0)} · Refunds: ${formatINR(m?.totalRefundedPaise ?? 0)}`}
                icon={IndianRupee}
                tone="success"
                glass
              />
              <MetricCard
                label="Platform Commission"
                value={formatINR(m?.totalCommissionPaise ?? 0)}
                hint={`Pending payouts: ${formatINR(m?.pendingSettlementPaise ?? 0)}`}
                icon={Wallet}
                tone="brand"
                glass
              />
              <MetricCard
                label="Sellers"
                value={m?.totalSellers ?? 0}
                hint={`${m?.pendingSellers ?? 0} pending · ${m?.suspendedSellers ?? 0} suspended`}
                icon={Store}
                tone={(m?.pendingSellers ?? 0) > 0 ? "warning" : "brand"}
                glass
              />
              <MetricCard
                label="Customers & Paid Orders"
                value={`${m?.totalCustomers ?? 0} / ${m?.paidOrdersCount ?? 0}`}
                hint={`Pending fulfillment: ${m?.pendingFulfillmentCount ?? 0}`}
                icon={Users}
                tone="neutral"
                glass
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard
                label="Active / Total Products"
                value={`${m?.activeProducts ?? 0} / ${m?.totalProducts ?? 0}`}
                hint="Published catalog items"
                icon={Package}
                tone="brand"
              />
              <MetricCard
                label="Out-of-Stock Products"
                value={m?.outOfStockProducts ?? 0}
                hint="Listings needing replenishment"
                icon={AlertTriangle}
                tone={(m?.outOfStockProducts ?? 0) > 0 ? "danger" : "success"}
              />
              <MetricCard
                label="Open Support Tickets"
                value={m?.openTickets ?? 0}
                hint="Unresolved customer cases"
                icon={Headphones}
                tone={(m?.openTickets ?? 0) > 0 ? "warning" : "neutral"}
              />
              <MetricCard
                label="Pending Returns"
                value={m?.pendingReturns ?? 0}
                hint="Awaiting review or inspection"
                icon={RotateCcw}
                tone="neutral"
              />
            </div>
          </div>
        )}
      </PageTransition>
    </PortalShell>
  );
}
