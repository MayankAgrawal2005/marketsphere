"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { formatINR } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";

export default function SellerSettlementsPage() {
  const { data } = useQuery({
    queryKey: ["seller", "settlements"],
    queryFn: () =>
      apiRequest<{
        summary: {
          grossPaise: number;
          commissionPaise: number;
          refundAdjustPaise: number;
          netProceedsPaise: number;
          pendingPaise: number;
          settledPaise: number;
        };
        entries: {
          id: string;
          grossPaise: number;
          commissionPaise: number;
          netProceedsPaise: number;
          settledAt: string | null;
          sellerOrderGroup: { order: { orderNumber: string } };
          settlementItem?: { batch: { batchNumber: string } } | null;
        }[];
      }>("/settlements/seller/statement"),
  });

  const s = data?.summary;

  return (
    <PortalShell title="Commissions & Settlements" allowedRoles={["SELLER"]} navItems={SELLER_NAV}>
      <div className="space-y-6">
        <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3 text-xs text-indigo-800">
          Settlement payouts shown here are simulated educational ledger batches. No real bank transfers occur.
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white p-4 border border-slate-200">
            <p className="text-xs text-slate-500">Gross Merchandise</p>
            <p className="text-xl font-bold text-slate-900 mt-1">{formatINR(s?.grossPaise ?? 0)}</p>
          </div>
          <div className="rounded-2xl bg-white p-4 border border-slate-200">
            <p className="text-xs text-slate-500">Platform Commission</p>
            <p className="text-xl font-bold text-slate-900 mt-1">{formatINR(s?.commissionPaise ?? 0)}</p>
          </div>
          <div className="rounded-2xl bg-white p-4 border border-slate-200">
            <p className="text-xs text-slate-500">Pending Payout</p>
            <p className="text-xl font-bold text-amber-700 mt-1">{formatINR(s?.pendingPaise ?? 0)}</p>
          </div>
          <div className="rounded-2xl bg-white p-4 border border-slate-200">
            <p className="text-xs text-slate-500">Settled (Simulated)</p>
            <p className="text-xl font-bold text-emerald-700 mt-1">{formatINR(s?.settledPaise ?? 0)}</p>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Gross</th>
                <th className="px-4 py-3">Commission</th>
                <th className="px-4 py-3">Net Proceeds</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.entries ?? []).map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-3 font-medium">{e.sellerOrderGroup.order.orderNumber}</td>
                  <td className="px-4 py-3">{formatINR(e.grossPaise)}</td>
                  <td className="px-4 py-3">{formatINR(e.commissionPaise)}</td>
                  <td className="px-4 py-3 font-semibold">{formatINR(e.netProceedsPaise)}</td>
                  <td className="px-4 py-3">
                    <Badge status={e.settledAt ? "COMPLETED" : "PENDING"}>
                      {e.settledAt ? `Settled (${e.settlementItem?.batch.batchNumber})` : "Pending"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </PortalShell>
  );
}
