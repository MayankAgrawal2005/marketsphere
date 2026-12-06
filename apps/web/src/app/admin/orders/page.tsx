"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { formatINR, formatISTDateTime } from "@marketsphere/shared";
import { apiPaginated } from "@/lib/api";
import { PortalShell, ADMIN_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";

interface AdminOrder {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  totalPaise: number;
  createdAt: string;
  customer: { fullName: string; email: string };
  paymentAttempts: { provider: string; providerPaymentId?: string | null; status: string }[];
}

export default function AdminOrdersPage() {
  const { data } = useQuery({
    queryKey: ["admin", "orders"],
    queryFn: () => apiPaginated<AdminOrder>("/orders/admin/list?limit=50"),
  });

  return (
    <PortalShell title="Orders & Payments" allowedRoles={["MARKETPLACE_ADMIN"]} navItems={ADMIN_NAV}>
      <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Order</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Payment</th>
              <th className="px-4 py-3">Order Status</th>
              <th className="px-4 py-3">Provider Ref</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(data?.items ?? []).map((o) => (
              <tr key={o.id}>
                <td className="px-4 py-3">
                  <p className="font-bold text-slate-900">{o.orderNumber}</p>
                  <p className="text-xs text-slate-500">{formatISTDateTime(o.createdAt)}</p>
                </td>
                <td className="px-4 py-3">
                  <p className="font-medium">{o.customer.fullName}</p>
                  <p className="text-xs text-slate-500">{o.customer.email}</p>
                </td>
                <td className="px-4 py-3 font-semibold">{formatINR(o.totalPaise)}</td>
                <td className="px-4 py-3">
                  <Badge status={o.paymentStatus}>{o.paymentStatus}</Badge>
                </td>
                <td className="px-4 py-3">
                  <Badge status={o.status}>{o.status.replaceAll("_", " ")}</Badge>
                </td>
                <td className="px-4 py-3 text-xs font-mono text-slate-600">
                  {o.paymentAttempts[0]?.providerPaymentId ?? o.paymentAttempts[0]?.provider ?? "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PortalShell>
  );
}
