"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { PortalShell, WAREHOUSE_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export default function WarehouseFulfillmentPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: whData } = useQuery({
    queryKey: ["warehouses"],
    queryFn: () => apiRequest<{ warehouses: { id: string; code: string; name: string }[] }>("/warehouses"),
  });

  const { data: queueData } = useQuery({
    queryKey: ["shipping", "queue"],
    queryFn: () =>
      apiRequest<{
        queue: {
          id: string;
          status: string;
          order: { orderNumber: string };
          seller: { storeName: string };
          items: { id: string; productNameSnapshot: string; quantity: number; shippedQuantity: number; cancelledQuantity: number }[];
        }[];
      }>("/shipping/queue"),
  });

  const { data: shipData } = useQuery({
    queryKey: ["shipping", "list"],
    queryFn: () =>
      apiRequest<{
        shipments: {
          id: string;
          trackingNumber: string;
          carrier: string;
          providerMode: string;
          status: string;
          warehouse: { code: string; name: string };
          sellerOrderGroup: { order: { orderNumber: string } };
        }[];
      }>("/shipping"),
  });

  const claimMutation = useMutation({
    mutationFn: (group: {
      id: string;
      items: { id: string; quantity: number; shippedQuantity: number; cancelledQuantity: number }[];
    }) =>
      apiRequest("/shipping", {
        method: "POST",
        body: JSON.stringify({
          sellerOrderGroupId: group.id,
          warehouseId: whData!.warehouses[0]!.id,
          items: group.items
            .map((i) => ({
              orderItemId: i.id,
              quantity: i.quantity - i.cancelledQuantity - i.shippedQuantity,
            }))
            .filter((i) => i.quantity > 0),
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["shipping"] });
      toast("Fulfillment claimed and shipment created.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not claim shipment.", "error"),
  });

  const advanceMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest(`/shipping/${id}/advance`, {
        method: "POST",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["shipping"] });
      toast("Shipment status updated.", "success");
    },
  });

  const nextStep: Record<string, string | null> = {
    CLAIMED: "PICKED",
    PICKED: "PACKED",
    PACKED: "DISPATCHED",
    DISPATCHED: "DELIVERED",
    IN_TRANSIT: "DELIVERED",
  };

  return (
    <PortalShell
      title="Fulfillment & Shipments"
      subtitle="Claim paid orders, pick, pack, dispatch, and track deliveries"
      allowedRoles={["WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"]}
      navItems={WAREHOUSE_NAV}
    >
      <div className="space-y-8">
        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Fulfillment Queue</h2>
          {(queueData?.queue.length ?? 0) === 0 ? (
            <p className="text-sm text-slate-500">No pending items in fulfillment queue.</p>
          ) : (
            queueData!.queue.map((g) => (
              <div key={g.id} className="rounded-2xl bg-white p-5 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-bold text-slate-900">
                    {g.order.orderNumber} · {g.seller.storeName}
                  </p>
                  <p className="text-sm text-slate-600">
                    {g.items.map((i) => `${i.productNameSnapshot} (${i.quantity - i.shippedQuantity} to ship)`).join(", ")}
                  </p>
                </div>
                <Button
                  size="sm"
                  disabled={!whData?.warehouses.length}
                  loading={claimMutation.isPending}
                  onClick={() => claimMutation.mutate(g)}
                >
                  Claim & Create Shipment
                </Button>
              </div>
            ))
          )}
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Active Shipments</h2>
          {(shipData?.shipments ?? []).map((s) => {
            const next = nextStep[s.status];
            return (
              <div key={s.id} className="rounded-2xl bg-white p-5 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-bold text-slate-900">
                    {s.trackingNumber} — {s.sellerOrderGroup.order.orderNumber}
                  </p>
                  <p className="text-xs text-slate-500">
                    {s.carrier} ({s.providerMode}) · Warehouse: {s.warehouse.code}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge status={s.status}>{s.status}</Badge>
                  {next && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => advanceMutation.mutate({ id: s.id, status: next })}
                    >
                      Mark {next}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </PortalShell>
  );
}
