"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatISTDateTime } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, WAREHOUSE_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

interface InboundItem {
  id: string;
  expectedQty: number;
  receivedQty: number;
  acceptedQty: number;
  damagedQty: number;
  variant: { sku: string; title: string; product: { name: string } };
}

interface InboundShipment {
  id: string;
  shipmentRef: string;
  status: string;
  carrierRef?: string | null;
  createdAt: string;
  seller: { storeName: string };
  warehouse: { code: string; name: string };
  items: InboundItem[];
}

export default function WarehouseInboundPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [receiving, setReceiving] = useState<InboundShipment | null>(null);
  const [lineInputs, setLineInputs] = useState<Record<string, { accepted: number; damaged: number }>>({});
  const [receiptNotes, setReceiptNotes] = useState("");
  const [closing, setClosing] = useState<InboundShipment | null>(null);
  const [closeReason, setCloseReason] = useState("");

  const { data } = useQuery({
    queryKey: ["inbound", "warehouse"],
    queryFn: () => apiRequest<{ shipments: InboundShipment[] }>("/inbound"),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "APPROVED" | "REJECTED" }) =>
      apiRequest(`/inbound/${id}/review`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          reason:
            decision === "APPROVED"
              ? "Approved for warehouse receiving"
              : "Rejected by warehouse operator",
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["inbound"] });
      void queryClient.invalidateQueries({ queryKey: ["warehouse", "overview"] });
      toast("Inbound shipment updated.", "success");
    },
  });

  const receiveMutation = useMutation({
    mutationFn: () => {
      const lines = receiving!.items
        .map((i) => {
          const inp = lineInputs[i.id] ?? { accepted: 0, damaged: 0 };
          return {
            inboundShipmentItemId: i.id,
            receivedQty: inp.accepted + inp.damaged,
            acceptedQty: inp.accepted,
            damagedQty: inp.damaged,
          };
        })
        .filter((l) => l.receivedQty > 0);

      return apiRequest(`/inbound/${receiving!.id}/receive`, {
        method: "POST",
        body: JSON.stringify({
          idempotencyKey: `rcpt-${receiving!.id}-${Date.now()}`,
          notes: receiptNotes || undefined,
          lines,
        }),
      });
    },
    onSuccess: () => {
      setReceiving(null);
      setReceiptNotes("");
      void queryClient.invalidateQueries({ queryKey: ["inbound"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
      void queryClient.invalidateQueries({ queryKey: ["warehouse", "overview"] });
      toast("Stock receipt recorded and inventory updated.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not record receipt.", "error"),
  });

  const completeMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/inbound/${closing!.id}/complete`, {
        method: "POST",
        body: JSON.stringify({ reason: closeReason }),
      }),
    onSuccess: () => {
      setClosing(null);
      setCloseReason("");
      void queryClient.invalidateQueries({ queryKey: ["inbound"] });
      toast("Shipment receiving completed.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not complete shipment.", "error"),
  });

  const openReceiveModal = (s: InboundShipment) => {
    const defaults: Record<string, { accepted: number; damaged: number }> = {};
    for (const item of s.items) {
      defaults[item.id] = {
        accepted: Math.max(0, item.expectedQty - item.receivedQty),
        damaged: 0,
      };
    }
    setLineInputs(defaults);
    setReceiving(s);
  };

  return (
    <PortalShell
      title="Incoming Stock Shipments"
      subtitle="Review, receive, inspect, and close seller inbound stock shipments"
      allowedRoles={["WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"]}
      navItems={WAREHOUSE_NAV}
    >
      <div className="space-y-4">
        {(data?.shipments ?? []).map((s) => (
          <div key={s.id} className="rounded-2xl bg-white p-5 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-bold text-slate-900">
                  {s.shipmentRef} — {s.seller.storeName} → {s.warehouse.code}
                </p>
                <p className="text-xs text-slate-500">
                  {formatISTDateTime(s.createdAt)}
                  {s.carrierRef ? ` · Carrier Ref: ${s.carrierRef}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge status={s.status}>{s.status.replaceAll("_", " ")}</Badge>
                {s.status === "REQUESTED" && (
                  <>
                    <Button size="sm" onClick={() => reviewMutation.mutate({ id: s.id, decision: "APPROVED" })}>
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => reviewMutation.mutate({ id: s.id, decision: "REJECTED" })}
                    >
                      Reject
                    </Button>
                  </>
                )}
                {["APPROVED", "IN_TRANSIT", "PARTIALLY_RECEIVED"].includes(s.status) && (
                  <Button size="sm" onClick={() => openReceiveModal(s)}>
                    Receive & Inspect
                  </Button>
                )}
                {s.status === "PARTIALLY_RECEIVED" && (
                  <Button size="sm" variant="outline" onClick={() => setClosing(s)}>
                    Complete Receiving
                  </Button>
                )}
              </div>
            </div>

            <div className="text-xs text-slate-700 space-y-1 pt-2 border-t border-slate-100">
              {s.items.map((i) => (
                <p key={i.id}>
                  <strong>{i.variant.product.name}</strong> ({i.variant.sku}) — Expected:{" "}
                  {i.expectedQty} | Received: {i.receivedQty} (Accepted: {i.acceptedQty}, Damaged:{" "}
                  {i.damagedQty}) | Remaining: {i.expectedQty - i.receivedQty}
                </p>
              ))}
            </div>
          </div>
        ))}
      </div>

      <Dialog open={!!receiving} onClose={() => setReceiving(null)} title={`Receive Stock — ${receiving?.shipmentRef ?? ""}`}>
        {receiving && (
          <div className="space-y-4">
            {receiving.items.map((item) => {
              const rem = item.expectedQty - item.receivedQty;
              const val = lineInputs[item.id] ?? { accepted: rem, damaged: 0 };
              return (
                <div key={item.id} className="rounded-xl bg-slate-50 p-3 border border-slate-200 space-y-2 text-xs">
                  <p className="font-semibold text-slate-900">
                    {item.variant.product.name} ({item.variant.sku}) — Remaining: {rem}
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <Input
                      label="Accepted (Sellable)"
                      type="number"
                      min={0}
                      max={rem}
                      value={val.accepted}
                      onChange={(e) =>
                        setLineInputs({
                          ...lineInputs,
                          [item.id]: { ...val, accepted: Number(e.target.value) },
                        })
                      }
                    />
                    <Input
                      label="Damaged (Quarantine)"
                      type="number"
                      min={0}
                      max={rem}
                      value={val.damaged}
                      onChange={(e) =>
                        setLineInputs({
                          ...lineInputs,
                          [item.id]: { ...val, damaged: Number(e.target.value) },
                        })
                      }
                    />
                  </div>
                </div>
              );
            })}
            <Input
              label="Inspection Notes (optional)"
              value={receiptNotes}
              onChange={(e) => setReceiptNotes(e.target.value)}
            />
            <Button className="w-full" loading={receiveMutation.isPending} onClick={() => receiveMutation.mutate()}>
              Confirm Stock Receipt
            </Button>
          </div>
        )}
      </Dialog>

      <Dialog open={!!closing} onClose={() => setClosing(null)} title="Complete Partial Shipment">
        <div className="space-y-3">
          <p className="text-xs text-slate-600">
            Unreceived units will be recorded as missing. Enter a discrepancy reason.
          </p>
          <Input
            label="Discrepancy Reason"
            value={closeReason}
            onChange={(e) => setCloseReason(e.target.value)}
            placeholder="e.g., 5 units short-shipped by carrier"
          />
          <Button className="w-full" loading={completeMutation.isPending} onClick={() => completeMutation.mutate()}>
            Close Receiving
          </Button>
        </div>
      </Dialog>
    </PortalShell>
  );
}
