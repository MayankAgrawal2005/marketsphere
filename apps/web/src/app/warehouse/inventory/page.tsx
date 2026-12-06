"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { PortalShell, WAREHOUSE_NAV } from "@/components/ui/PortalShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export default function WarehouseInventoryPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [selected, setSelected] = useState<{ variantId: string; warehouseId: string } | null>(null);
  const [delta, setDelta] = useState(10);
  const [reason, setReason] = useState("Restock receipt");

  const { data } = useQuery({
    queryKey: ["inventory", "balances"],
    queryFn: () =>
      apiRequest<{
        balances: {
          id: string;
          variantId: string;
          warehouseId: string;
          onHandQty: number;
          reservedQty: number;
          committedQty: number;
          availableQty: number;
          quarantinedQty: number;
          warehouse: { code: string; name: string };
          variant: { sku: string; title: string; product: { name: string } };
        }[];
      }>("/inventory/balances"),
  });

  const adjustMutation = useMutation({
    mutationFn: () =>
      apiRequest("/inventory/movements", {
        method: "POST",
        body: JSON.stringify({
          variantId: selected!.variantId,
          warehouseId: selected!.warehouseId,
          movementType: delta > 0 ? "RECEIPT" : "ADJUSTMENT",
          quantity: delta,
          reason,
        }),
      }),
    onSuccess: () => {
      setSelected(null);
      void queryClient.invalidateQueries({ queryKey: ["inventory", "balances"] });
      toast("Stock movement recorded.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Adjustment failed.", "error"),
  });

  return (
    <PortalShell
      title="Warehouse Inventory"
      allowedRoles={["WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"]}
      navItems={WAREHOUSE_NAV}
    >
      <div className="space-y-4">
        {selected && (
          <div className="rounded-2xl bg-white p-5 border border-indigo-200 flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Quantity (+/-)</label>
              <input
                type="number"
                value={delta}
                onChange={(e) => setDelta(Number(e.target.value))}
                className="h-9 w-28 rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div className="flex-1 min-w-48">
              <label className="block text-xs font-medium text-slate-600 mb-1">Reason</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <Button size="sm" onClick={() => adjustMutation.mutate()}>
              Save Movement
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(null)}>
              Cancel
            </Button>
          </div>
        )}

        <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Product / SKU</th>
                <th className="px-4 py-3">Warehouse</th>
                <th className="px-4 py-3">On Hand</th>
                <th className="px-4 py-3">Reserved</th>
                <th className="px-4 py-3">Committed</th>
                <th className="px-4 py-3">Available</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.balances ?? []).map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{b.variant.product.name}</p>
                    <p className="text-xs text-slate-500">
                      {b.variant.sku} · {b.variant.title}
                    </p>
                  </td>
                  <td className="px-4 py-3">{b.warehouse.code}</td>
                  <td className="px-4 py-3">{b.onHandQty}</td>
                  <td className="px-4 py-3">{b.reservedQty}</td>
                  <td className="px-4 py-3">{b.committedQty}</td>
                  <td className="px-4 py-3 font-bold text-indigo-700">{b.availableQty}</td>
                  <td className="px-4 py-3">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setSelected({ variantId: b.variantId, warehouseId: b.warehouseId })
                      }
                    >
                      Adjust
                    </Button>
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
