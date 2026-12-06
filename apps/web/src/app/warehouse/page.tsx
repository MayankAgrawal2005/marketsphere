"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { PortalShell, WAREHOUSE_NAV } from "@/components/ui/PortalShell";

export default function WarehouseOverviewPage() {
  const { data } = useQuery({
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
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Pending Inbound Requests</p>
            <p className="text-2xl font-bold text-indigo-700 mt-1">{m?.pendingInbound ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Shipments Awaiting Receipt</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{m?.awaitingReceipt ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Low-Stock SKUs</p>
            <p className="text-2xl font-bold text-amber-600 mt-1">{m?.lowStockSkus ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Reserved Units</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{m?.totalReservedUnits ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Awaiting Pick</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{m?.awaitingPick ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Awaiting Pack</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{m?.awaitingPack ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Awaiting Dispatch</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{m?.awaitingDispatch ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Pending Return Inspections</p>
            <p className="text-2xl font-bold text-rose-600 mt-1">{m?.pendingReturns ?? 0}</p>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-6 border border-slate-200 flex flex-wrap gap-3">
          <Link href="/warehouse/inbound" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium">
            Review Incoming Stock
          </Link>
          <Link href="/warehouse/fulfillment" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700">
            Open Fulfillment Queue
          </Link>
          <Link href="/warehouse/inventory" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700">
            Manage Inventory
          </Link>
          <Link href="/warehouse/returns" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700">
            Inspect Returns
          </Link>
        </div>
      </div>
    </PortalShell>
  );
}
