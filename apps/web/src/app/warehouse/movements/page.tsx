"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { formatISTDateTime } from "@marketsphere/shared";
import { apiPaginated } from "@/lib/api";
import { PortalShell, WAREHOUSE_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";

interface MovementRow {
  id: string;
  movementType: string;
  quantityDelta: number;
  reason: string;
  createdAt: string;
  warehouse: { code: string };
  variant: { sku: string; product: { name: string } };
  actor?: { fullName: string } | null;
}

export default function WarehouseMovementsPage() {
  const { data } = useQuery({
    queryKey: ["inventory", "movements"],
    queryFn: () => apiPaginated<MovementRow>("/inventory/movements?limit=50"),
  });

  return (
    <PortalShell title="Stock Movement History" allowedRoles={["WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"]} navItems={WAREHOUSE_NAV}>
      <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Timestamp (IST)</th>
              <th className="px-4 py-3">SKU / Product</th>
              <th className="px-4 py-3">Warehouse</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Delta</th>
              <th className="px-4 py-3">Reason</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(data?.items ?? []).map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3 text-xs text-slate-500">{formatISTDateTime(m.createdAt)}</td>
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-900">{m.variant.product.name}</p>
                  <p className="text-xs text-slate-500">{m.variant.sku}</p>
                </td>
                <td className="px-4 py-3">{m.warehouse.code}</td>
                <td className="px-4 py-3">
                  <Badge tone="neutral">{m.movementType}</Badge>
                </td>
                <td className={`px-4 py-3 font-bold ${m.quantityDelta >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                  {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">{m.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PortalShell>
  );
}
