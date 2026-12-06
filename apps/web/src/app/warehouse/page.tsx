"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Truck,
  PackageCheck,
  AlertTriangle,
  Lock,
  ClipboardList,
  Package,
  Send,
  RotateCcw,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { PortalShell, WAREHOUSE_NAV } from "@/components/ui/PortalShell";
import { MetricCard } from "@/components/ui/MetricCard";
import { MetricGridSkeleton } from "@/components/ui/Skeleton";
import { Button } from "@/components/ui/Button";
import { PageTransition } from "@/components/ui/Motion";

export default function WarehouseOverviewPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["warehouse", "overview"],
    queryFn: () =>
      apiRequest<{
        metrics: {
          pendingInbound: number;
          awaitingReceipt: number;
          lowStockSkus: number;
          totalReservedUnits: number;
          awaitingPick: number;
          awaitingPack: number;
          awaitingDispatch: number;
          pendingReturns: number;
        };
      }>("/reports/warehouse/overview"),
  });

  const m = data?.metrics;

  return (
    <PortalShell
      title="Warehouse Overview"
      subtitle="Inbound stock, inventory health, and order fulfillment"
      allowedRoles={["WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"]}
      navItems={WAREHOUSE_NAV}
    >
      <PageTransition className="space-y-6">
        <div className="flex flex-wrap gap-3">
          <Link href="/warehouse/inbound">
            <Button>
              <Truck className="h-4 w-4" /> Review Incoming Stock
            </Button>
          </Link>
          <Link href="/warehouse/fulfillment">
            <Button variant="secondary">
              <ClipboardList className="h-4 w-4" /> Open Fulfillment Queue
            </Button>
          </Link>
          <Link href="/warehouse/inventory">
            <Button variant="outline">
              <Package className="h-4 w-4" /> Manage Inventory
            </Button>
          </Link>
          <Link href="/warehouse/returns">
            <Button variant="outline">
              <RotateCcw className="h-4 w-4" /> Inspect Returns
            </Button>
          </Link>
        </div>

        {isLoading ? (
          <MetricGridSkeleton count={8} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Pending Inbound Requests"
              value={m?.pendingInbound ?? 0}
              hint="Awaiting approval"
              icon={Truck}
              tone="brand"
              glass
            />
            <MetricCard
              label="Awaiting Receipt"
              value={m?.awaitingReceipt ?? 0}
              hint="Approved / in transit"
              icon={PackageCheck}
              tone="brand"
              glass
            />
            <MetricCard
              label="Low-Stock SKUs"
              value={m?.lowStockSkus ?? 0}
              hint="Threshold ≤ 5 units"
              icon={AlertTriangle}
              tone={(m?.lowStockSkus ?? 0) > 0 ? "warning" : "success"}
            />
            <MetricCard
              label="Reserved Units"
              value={(m?.totalReservedUnits ?? 0).toLocaleString("en-IN")}
              hint="Held in active checkouts"
              icon={Lock}
              tone="neutral"
            />
            <MetricCard
              label="Awaiting Pick"
              value={m?.awaitingPick ?? 0}
              hint="Confirmed orders to pick"
              icon={ClipboardList}
              tone="brand"
            />
            <MetricCard
              label="Awaiting Pack"
              value={m?.awaitingPack ?? 0}
              hint="Picked items to pack"
              icon={Package}
              tone="warning"
            />
            <MetricCard
              label="Awaiting Dispatch"
              value={m?.awaitingDispatch ?? 0}
              hint="Ready for carrier pickup"
              icon={Send}
              tone="brand"
            />
            <MetricCard
              label="Pending Return Inspections"
              value={m?.pendingReturns ?? 0}
              hint="Awaiting condition check"
              icon={RotateCcw}
              tone={(m?.pendingReturns ?? 0) > 0 ? "danger" : "neutral"}
            />
          </div>
        )}
      </PageTransition>
    </PortalShell>
  );
}
