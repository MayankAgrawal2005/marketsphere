"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Send } from "lucide-react";
import { formatISTDateTime } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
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
    queryFn: () => apiRequest<{ warehouses: { id: string; code: string; name: string }[] }>("/warehouses"),
  });

  const { data: prodData } = useQuery({
    queryKey: ["seller", "products"],
    queryFn: () =>
      apiRequest<{
        products: { id: string; name: string; variants: { id: string; sku: string; title: string }[] }[];
      }>("/catalog/seller/products"),
  });

  const { data: shipData } = useQuery({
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
    onError: (err) => toast(err instanceof Error ? err.message : "Could not submit shipment.", "error"),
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

  return (
    <PortalShell
      title="Inbound Stock Shipments"
      subtitle="Send inventory to MarketSphere warehouses for receiving and fulfillment"
      allowedRoles={["SELLER"]}
      navItems={SELLER_NAV}
    >
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <p className="text-sm text-slate-600">
            Stock becomes sellable only after warehouse inspection and receipt.
          </p>
          <Button onClick={() => setShowCreate(true)} disabled={allVariants.length === 0}>
            <Plus className="h-4 w-4" /> Send Stock to Warehouse
          </Button>
        </div>

        <div className="space-y-3">
          {(shipData?.shipments ?? []).map((s) => (
            <div key={s.id} className="rounded-2xl bg-white p-5 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-900">
                    {s.shipmentRef} → {s.warehouse.name} ({s.warehouse.code})
                  </p>
                  <p className="text-xs text-slate-500">{formatISTDateTime(s.createdAt)}</p>
                </div>
                <Badge status={s.status}>{s.status.replaceAll("_", " ")}</Badge>
              </div>

              {s.decisionReason && (
                <p className="text-xs text-slate-600 bg-slate-50 p-2 rounded-lg">
                  Warehouse note: {s.decisionReason}
                </p>
              )}

              <div className="text-xs text-slate-700 space-y-1">
                {s.items.map((i) => (
                  <p key={i.id}>
                    <strong>{i.variant.product.name}</strong> ({i.variant.sku}) — Expected:{" "}
                    {i.expectedQty} | Accepted: {i.acceptedQty} | Damaged: {i.damagedQty} | Missing:{" "}
                    {i.missingQty}
                  </p>
                ))}
              </div>

              {s.status === "APPROVED" && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                  <input
                    type="text"
                    value={carrierRefs[s.id] ?? ""}
                    onChange={(e) => setCarrierRefs({ ...carrierRefs, [s.id]: e.target.value })}
                    placeholder="Courier / LR tracking reference"
                    className="h-9 rounded-lg border border-slate-300 px-3 text-xs flex-1 min-w-48"
                  />
                  <Button
                    size="sm"
                    disabled={!(carrierRefs[s.id] ?? "").trim()}
                    onClick={() =>
                      dispatchMutation.mutate({ id: s.id, carrierRef: carrierRefs[s.id] ?? "" })
                    }
                  >
                    <Send className="h-3.5 w-3.5" /> Mark Dispatched
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => cancelMutation.mutate(s.id)}>
                    Cancel
                  </Button>
                </div>
              )}

              {s.status === "REQUESTED" && (
                <div className="pt-2 border-t border-slate-100">
                  <Button size="sm" variant="outline" onClick={() => cancelMutation.mutate(s.id)}>
                    Cancel Request
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <Dialog open={showCreate} onClose={() => setShowCreate(false)} title="Send Stock to Warehouse">
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Destination Warehouse</label>
            <select
              value={warehouseId || whData?.warehouses[0]?.id || ""}
              onChange={(e) => setWarehouseId(e.target.value)}
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
            >
              {(whData?.warehouses ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Product Variant / SKU</label>
            <select
              value={variantId || allVariants[0]?.id || ""}
              onChange={(e) => setVariantId(e.target.value)}
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
            >
              {allVariants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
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
