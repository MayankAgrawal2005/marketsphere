"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { formatINR } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, ADMIN_NAV } from "@/components/ui/PortalShell";

export default function AdminDashboardPage() {
  const { data } = useQuery({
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
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Net Revenue (Gross)</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{formatINR(m?.netRevenuePaise ?? 0)}</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Gross: {formatINR(m?.grossRevenuePaise ?? 0)} · Refunds: {formatINR(m?.totalRefundedPaise ?? 0)}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Platform Commission</p>
            <p className="text-2xl font-bold text-indigo-700 mt-1">{formatINR(m?.totalCommissionPaise ?? 0)}</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Pending payouts: {formatINR(m?.pendingSettlementPaise ?? 0)}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Sellers (Approved / Pending)</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {m?.totalSellers ?? 0}{" "}
              <span className="text-sm font-normal text-amber-700">({m?.pendingSellers ?? 0} pending)</span>
            </p>
            <p className="text-xs text-slate-500 mt-0.5">Suspended: {m?.suspendedSellers ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Customers & Paid Orders</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {m?.totalCustomers ?? 0} / {m?.paidOrdersCount ?? 0}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Pending fulfillment: {m?.pendingFulfillmentCount ?? 0}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white p-4 border border-slate-200">
            <p className="text-xs text-slate-500">Active / Total Products</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {m?.activeProducts ?? 0} / {m?.totalProducts ?? 0}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 border border-slate-200">
            <p className="text-xs text-slate-500">Out-of-Stock Products</p>
            <p className="text-xl font-bold text-rose-600 mt-1">{m?.outOfStockProducts ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white p-4 border border-slate-200">
            <p className="text-xs text-slate-500">Open Support Tickets</p>
            <p className="text-xl font-bold text-amber-700 mt-1">{m?.openTickets ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white p-4 border border-slate-200">
            <p className="text-xs text-slate-500">Pending Returns</p>
            <p className="text-xl font-bold text-slate-900 mt-1">{m?.pendingReturns ?? 0}</p>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-6 border border-slate-200 flex flex-wrap gap-3">
          <Link href="/admin/sellers" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium">
            Review Seller Applications
          </Link>
          <Link href="/admin/staff" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700">
            Manage Staff
          </Link>
          <Link href="/admin/orders" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700">
            Orders & Payments
          </Link>
          <Link href="/admin/settlements" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700">
            Process Settlements
          </Link>
        </div>
      </div>
    </PortalShell>
  );
}
