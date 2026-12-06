"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Package, ClipboardList } from "lucide-react";
import { apiRequest, resolveImageUrl } from "@/lib/api";
import { PortalShell, WAREHOUSE_NAV } from "@/components/ui/PortalShell";
import { Badge, humanizeStatus } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageTransition } from "@/components/ui/Motion";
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
          items: {
            id: string;
            productNameSnapshot: string;
            quantity: number;
            shippedQuantity: number;
            cancelledQuantity: number;
            variant?: { product?: { images?: { publicUrl: string }[] } };
          }[];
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
      <PageTransition className="space-y-8">
        <div className="space-y-4">
          <h2 className="font-heading text-[20px] font-bold text-[#101828]">Fulfillment Queue</h2>
          {(queueData?.queue.length ?? 0) === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No orders awaiting fulfillment"
              description="Paid and confirmed seller orders ready for picking will appear here."
            />
          ) : (
            queueData!.queue.map((g) => (
              <div key={g.id} className="ms-card p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-heading text-[17px] font-bold text-[#101828] ms-num">
                      {g.order.orderNumber} · {g.seller.storeName}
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
                <div className="flex flex-wrap gap-2.5">
                  {g.items.map((i) => {
                    const thumb = resolveImageUrl(i.variant?.product?.images?.[0]?.publicUrl);
                    const toShip = i.quantity - i.cancelledQuantity - i.shippedQuantity;
                    return (
                      <div
                        key={i.id}
                        className="inline-flex items-center gap-2.5 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] pr-3 p-1.5"
                      >
                        <div className="h-10 w-10 rounded-[8px] bg-white border border-[#E2E8F0] overflow-hidden shrink-0 flex items-center justify-center">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={i.productNameSnapshot}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Package className="h-4 w-4 text-slate-300" />
                          )}
                        </div>
                        <span className="text-[13.5px] font-medium text-[#101828]">
                          {i.productNameSnapshot}{" "}
                          <span className="text-[#5B45F5] ms-num">({toShip} to ship)</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="space-y-4">
          <h2 className="font-heading text-[20px] font-bold text-[#101828]">Active Shipments</h2>
          {(shipData?.shipments ?? []).map((s) => {
            const next = nextStep[s.status];
            return (
              <div
                key={s.id}
                className="ms-card p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div>
                  <p className="font-heading text-[16.5px] font-bold text-[#101828] ms-num">
                    {s.trackingNumber} — {s.sellerOrderGroup.order.orderNumber}
                  </p>
                  <p className="text-[13px] text-[#64748B]">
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
                      {next === "DELIVERED"
                        ? "Simulate Delivered (Test)"
                        : `Mark ${humanizeStatus(next)}`}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </PageTransition>
    </PortalShell>
  );
}
