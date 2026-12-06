"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { formatINR } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";

export default function SellerOverviewPage() {
  const { data } = useQuery({
    queryKey: ["seller", "overview"],
    queryFn: () =>
      apiRequest<{
        metrics: {
          sellerStatus: string;
          productsCount: number;
          paidOrdersCount: number;
          grossSalesPaise: number;
          commissionPaise: number;
          netProceedsPaise: number;
          openReturns: number;
        };
      }>("/reports/seller/overview"),
  });

  const m = data?.metrics;

  return (
    <PortalShell
      title="Seller Portal"
      subtitle="Manage your catalog, inventory, orders, and earnings"
      allowedRoles={["SELLER"]}
      navItems={SELLER_NAV}
    >
      <div className="space-y-6">
        {m && m.sellerStatus !== "APPROVED" && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900 flex items-center justify-between">
            <span>
              Your seller account status is <strong>{m.sellerStatus}</strong>. Listings can be published once approved.
            </span>
            <Badge status={m.sellerStatus}>{m.sellerStatus}</Badge>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs font-medium text-slate-500">Total Products</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{m?.productsCount ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs font-medium text-slate-500">Paid Orders</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{m?.paidOrdersCount ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs font-medium text-slate-500">Gross Sales</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{formatINR(m?.grossSalesPaise ?? 0)}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs font-medium text-slate-500">Net Proceeds</p>
            <p className="text-2xl font-bold text-emerald-700 mt-1">{formatINR(m?.netProceedsPaise ?? 0)}</p>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-6 border border-slate-200 flex flex-wrap gap-3">
          <Link href="/seller/products" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium">
            Manage Products
          </Link>
          <Link href="/seller/orders" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700">
            View Seller Orders
          </Link>
          <Link href="/seller/settlements" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700">
            View Settlements
          </Link>
        </div>
      </div>
    </PortalShell>
  );
}
