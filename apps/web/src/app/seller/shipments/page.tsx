"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Send, Truck, Warehouse } from "lucide-react";
import { formatISTDateTime } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input, Select } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { PageTransition } from "@/components/ui/Motion";
import { useToast } from "@/components/ui/Toast";

export default function SellerShipmentsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const [warehouseId, setWarehouseId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [expectedQty, setExpectedQty] = useState(25);
  const [notes, setNotes] = useState("");
  const [carrierRefs, setCarrierRefs] = useState<Record<string, string>>({});

  const { data: whData } = useQuery({
    queryKey: ["warehouses", "seller"],
    queryFn: () =>
      apiRequest<{ warehouses: { id: string; code: string; name: string }[] }>("/warehouses"),
  });

  const { data: prodData } = useQuery({
    queryKey: ["seller", "products"],
    queryFn: () =>
      apiRequest<{
        products: {
          id: string;
          name: string;
          variants: { id: string; sku: string; title: string }[];
        }[];
      }>("/catalog/seller/products"),
  });

  const { data: shipData, isLoading } = useQuery({
    queryKey: ["inbound", "seller"],
    queryFn: () =>
      apiRequest<{
        shipments: {
          id: string;
          shipmentRef: string;
          status: string;
          carrierRef?: string | null;
          decisionReason?: string | null;
          createdAt: string;
          warehouse: { code: string; name: string };
          items: {
            id: string;
            expectedQty: number;
            receivedQty: number;
            acceptedQty: number;
            damagedQty: number;
            missingQty: number;
            variant: { sku: string; product: { name: string } };
          }[];
        }[];
      }>("/inbound"),
  });

  const allVariants = (prodData?.products ?? []).flatMap((p) =>
    p.variants.map((v) => ({ id: v.id, label: `${p.name} — ${v.sku} (${v.title})` }))
  );

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest("/inbound", {
        method: "POST",
        body: JSON.stringify({
          warehouseId: warehouseId || whData?.warehouses[0]?.id,
          notes: notes || undefined,
          items: [{ variantId: variantId || allVariants[0]?.id, expectedQty }],
        }),
      }),
    onSuccess: () => {
      setShowCreate(false);
      setNotes("");
      void queryClient.invalidateQueries({ queryKey: ["inbound"] });
      toast("Inbound stock shipment submitted for warehouse approval.", "success");
    },
    onError: (err) =>
      toast(err instanceof Error ? err.message : "Could not submit shipment.", "error"),
  });

  const dispatchMutation = useMutation({
    mutationFn: ({ id, carrierRef }: { id: string; carrierRef: string }) =>
      apiRequest(`/inbound/${id}/dispatch`, {
        method: "POST",
        body: JSON.stringify({ carrierRef }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["inbound"] });
      toast("Stock shipment marked as in transit.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not dispatch.", "error"),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/inbound/${id}/cancel`, { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["inbound"] });
      toast("Stock shipment cancelled.", "info");
    },
  });

  const shipments = shipData?.shipments ?? [];

  return (
    <PortalShell
      title="Inbound Stock Shipments"
      subtitle="Send inventory to MarketSphere warehouses for receiving and fulfillment"
      allowedRoles={["SELLER"]}
      navItems={SELLER_NAV}
    >
      <PageTransition className="space-y-6">
        <div className="ms-card p-4 flex flex-wrap justify-between items-center gap-3">
          <p className="text-[14.5px] text-[#64748B]">
            Stock becomes sellable only after warehouse inspection and receipt.
          </p>
          <Button onClick={() => setShowCreate(true)} disabled={allVariants.length === 0}>
            <Plus className="h-4 w-4" /> Send Stock to Warehouse
          </Button>
        </div>

        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-36 w-full rounded-[16px]" />
            <Skeleton className="h-36 w-full rounded-[16px]" />
          </div>
        ) : shipments.length === 0 ? (
          <EmptyState
            icon={Truck}
            title="No inbound stock shipments yet"
            description="Send inventory to an approved MarketSphere warehouse to make your products available for purchase."
            action={
              allVariants.length > 0 ? (
                <Button onClick={() => setShowCreate(true)}>
                  <Plus className="h-4 w-4" /> Send Stock to Warehouse
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-4">
            {shipments.map((s) => {
              const totalExpected = s.items.reduce((sum, i) => sum + i.expectedQty, 0);
              const totalReceived = s.items.reduce((sum, i) => sum + i.receivedQty, 0);
              const pct = totalExpected > 0 ? Math.min(100, Math.round((totalReceived / totalExpected) * 100)) : 0;

              return (
                <div key={s.id} className="ms-card p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5">
                        <span className="font-heading text-[18px] font-bold text-[#101828] ms-num">
                          {s.shipmentRef}
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#344054]">
                          <Warehouse className="h-4 w-4 text-[#5B45F5]" />
                          {s.warehouse.name} ({s.warehouse.code})
                        </span>
                      </div>
                      <p className="text-[13px] text-[#64748B] ms-num">
                        Created {formatISTDateTime(s.createdAt)}
                        {s.carrierRef ? ` · Courier Ref: ${s.carrierRef}` : ""}
                      </p>
                    </div>
                    <Badge status={s.status}>{s.status}</Badge>
                  </div>

                  {s.decisionReason && (
                    <p className="text-[13.5px] text-[#344054] bg-[#F8FAFC] border border-[#E2E8F0] px-3.5 py-2.5 rounded-[10px]">
                      <strong className="text-[#101828]">Warehouse note:</strong> {s.decisionReason}
                    </p>
                  )}

                  {/* Progress bar */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[12.5px] text-[#64748B] ms-num">
                      <span>Receiving progress</span>
                      <span className="font-semibold text-[#101828]">
                        {totalReceived} / {totalExpected} units ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#5B45F5] transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-[#E2E8F0] rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC]/60">
                    {s.items.map((i) => (
                      <div
                        key={i.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-semibold text-[14.5px] text-[#101828]">
                            {i.variant.product.name}
                          </p>
                          <p className="text-[13px] text-[#64748B] ms-num">SKU: {i.variant.sku}</p>
                        </div>
                        <div className="grid grid-cols-4 gap-3 text-center ms-num">
                          <div className="rounded-[8px] bg-white px-2.5 py-1.5 border border-[#E2E8F0]">
                            <p className="text-[11px] text-[#64748B]">Expected</p>
                            <p className="font-bold text-[14px] text-[#101828]">{i.expectedQty}</p>
                          </div>
                          <div className="rounded-[8px] bg-white px-2.5 py-1.5 border border-[#E2E8F0]">
                            <p className="text-[11px] text-[#64748B]">Accepted</p>
                            <p className="font-bold text-[14px] text-[#059669]">{i.acceptedQty}</p>
                          </div>
                          <div className="rounded-[8px] bg-white px-2.5 py-1.5 border border-[#E2E8F0]">
                            <p className="text-[11px] text-[#64748B]">Damaged</p>
                            <p className="font-bold text-[14px] text-[#DC2626]">{i.damagedQty}</p>
                          </div>
                          <div className="rounded-[8px] bg-white px-2.5 py-1.5 border border-[#E2E8F0]">
                            <p className="text-[11px] text-[#64748B]">Missing</p>
                            <p className="font-bold text-[14px] text-[#D97706]">{i.missingQty}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {s.status === "APPROVED" && (
                    <div className="flex flex-wrap gap-2.5 pt-2 border-t border-[#E2E8F0]">
                      <input
                        type="text"
                        value={carrierRefs[s.id] ?? ""}
                        onChange={(e) =>
                          setCarrierRefs({ ...carrierRefs, [s.id]: e.target.value })
                        }
                        placeholder="Courier / LR tracking reference"
                        className="h-10 rounded-[10px] border border-[#E2E8F0] px-3.5 text-[14px] flex-1 min-w-48"
                      />
                      <Button
                        size="sm"
                        disabled={!(carrierRefs[s.id] ?? "").trim()}
                        onClick={() =>
                          dispatchMutation.mutate({
                            id: s.id,
                            carrierRef: carrierRefs[s.id] ?? "",
                          })
                        }
                      >
                        <Send className="h-3.5 w-3.5" /> Mark Dispatched
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => cancelMutation.mutate(s.id)}
                      >
                        Cancel
                      </Button>
                    </div>
                  )}

                  {s.status === "REQUESTED" && (
                    <div className="pt-2 border-t border-[#E2E8F0]">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => cancelMutation.mutate(s.id)}
                      >
                        Cancel Request
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </PageTransition>

      <Dialog
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Send Stock to Warehouse"
        subtitle="Create an inbound shipment request for warehouse receiving"
      >
        <div className="space-y-4">
          <Select
            label="Destination Warehouse"
            value={warehouseId || whData?.warehouses[0]?.id || ""}
            onChange={(e) => setWarehouseId(e.target.value)}
          >
            {(whData?.warehouses ?? []).map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({w.code})
              </option>
            ))}
          </Select>

          <Select
            label="Product Variant / SKU"
            value={variantId || allVariants[0]?.id || ""}
            onChange={(e) => setVariantId(e.target.value)}
          >
            {allVariants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </Select>

          <Input
            label="Expected Quantity"
            type="number"
            min={1}
            value={expectedQty}
            onChange={(e) => setExpectedQty(Number(e.target.value))}
          />
          <Input
            label="Notes (optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Carton count or packing notes"
          />
          <Button
            className="w-full"
            size="lg"
            loading={createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            Submit Stock Shipment Request
          </Button>
        </div>
      </Dialog>
    </PortalShell>
  );
}
