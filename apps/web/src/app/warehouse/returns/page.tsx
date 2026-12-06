"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { PortalShell, WAREHOUSE_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

interface ReturnItemRow {
  id: string;
  quantity: number;
  orderItem: { productNameSnapshot: string; skuSnapshot: string };
}

interface ReturnReq {
  id: string;
  status: string;
  reason: string;
  order: { orderNumber: string };
  customer: { fullName: string };
  items: ReturnItemRow[];
}

export default function WarehouseReturnsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [inspecting, setInspecting] = useState<ReturnReq | null>(null);
  const [restockMap, setRestockMap] = useState<Record<string, { restock: number; damaged: number }>>({});

  const { data: whData } = useQuery({
    queryKey: ["warehouses"],
    queryFn: () => apiRequest<{ warehouses: { id: string; code: string }[] }>("/warehouses"),
  });

  const { data } = useQuery({
    queryKey: ["warehouse", "returns"],
    queryFn: () => apiRequest<{ returns: ReturnReq[] }>("/returns"),
  });

  const inspectMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/returns/${inspecting!.id}/inspect`, {
        method: "POST",
        body: JSON.stringify({
          warehouseId: whData!.warehouses[0]!.id,
          inspections: inspecting!.items.map((i) => ({
            returnItemId: i.id,
            restockableQty: restockMap[i.id]?.restock ?? i.quantity,
            damagedQty: restockMap[i.id]?.damaged ?? 0,
          })),
        }),
      }),
    onSuccess: () => {
      setInspecting(null);
      void queryClient.invalidateQueries({ queryKey: ["warehouse", "returns"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
      toast("Return inspection recorded.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Inspection failed.", "error"),
  });

  return (
    <PortalShell title="Return Inspection" allowedRoles={["WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"]} navItems={WAREHOUSE_NAV}>
      <div className="space-y-3">
        {(data?.returns ?? []).map((r) => (
          <div key={r.id} className="rounded-2xl bg-white p-5 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-bold text-slate-900">
                Order {r.order.orderNumber} — {r.customer.fullName}
              </p>
              <p className="text-xs text-slate-600 mt-1">
                {r.items.map((i) => `${i.orderItem.productNameSnapshot} × ${i.quantity}`).join(", ")}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge status={r.status}>{r.status.replaceAll("_", " ")}</Badge>
              {(r.status === "APPROVED" || r.status === "RECEIVED") && (
                <Button
                  size="sm"
                  onClick={() => {
                    const m: Record<string, { restock: number; damaged: number }> = {};
                    for (const item of r.items) m[item.id] = { restock: item.quantity, damaged: 0 };
                    setRestockMap(m);
                    setInspecting(r);
                  }}
                >
                  Inspect Items
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      <Dialog open={!!inspecting} onClose={() => setInspecting(null)} title="Inspect Returned Items">
        {inspecting && (
          <div className="space-y-4">
            {inspecting.items.map((i) => {
              const v = restockMap[i.id] ?? { restock: i.quantity, damaged: 0 };
              return (
                <div key={i.id} className="rounded-xl bg-slate-50 p-3 border border-slate-200 space-y-2 text-xs">
                  <p className="font-semibold">
                    {i.orderItem.productNameSnapshot} (Qty: {i.quantity})
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <Input
                      label="Restockable"
                      type="number"
                      min={0}
                      max={i.quantity}
                      value={v.restock}
                      onChange={(e) =>
                        setRestockMap({ ...restockMap, [i.id]: { ...v, restock: Number(e.target.value) } })
                      }
                    />
                    <Input
                      label="Damaged (Quarantine)"
                      type="number"
                      min={0}
                      max={i.quantity}
                      value={v.damaged}
                      onChange={(e) =>
                        setRestockMap({ ...restockMap, [i.id]: { ...v, damaged: Number(e.target.value) } })
                      }
                    />
                  </div>
                </div>
              );
            })}
            <Button className="w-full" loading={inspectMutation.isPending} onClick={() => inspectMutation.mutate()}>
              Save Inspection
            </Button>
          </div>
        )}
      </Dialog>
    </PortalShell>
  );
}
