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
          activeProducts: number;
          paidOrdersCount: number;
          grossRevenuePaise: number;
          totalRefundedPaise: number;
          netRevenuePaise: number;
          totalCommissionPaise: number;
          openTickets: number;
        };
      }>("/reports/admin/overview"),
  });

  const m = data?.metrics;

  return (
    <PortalShell
      title="Marketplace Administration"
      subtitle="Live marketplace metrics derived from persisted records"
      allowedRoles={["MARKETPLACE_ADMIN"]}
      navItems={ADMIN_NAV}
    >
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Net Revenue</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{formatINR(m?.netRevenuePaise ?? 0)}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Platform Commission</p>
            <p className="text-2xl font-bold text-indigo-700 mt-1">{formatINR(m?.totalCommissionPaise ?? 0)}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Approved Sellers ({m?.pendingSellers ?? 0} pending)</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{m?.totalSellers ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 border border-slate-200">
            <p className="text-xs text-slate-500">Paid Orders</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{m?.paidOrdersCount ?? 0}</p>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-6 border border-slate-200 flex flex-wrap gap-3">
          <Link href="/admin/sellers" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium">
            Review Seller Applications
          </Link>
          <Link href="/admin/settlements" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700">
            Process Simulated Settlements
          </Link>
        </div>
      </div>
    </PortalShell>
  );
}
