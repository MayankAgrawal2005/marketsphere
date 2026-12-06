"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Truck, CheckCircle2, XCircle, PackageCheck, Warehouse } from "lucide-react";
import { formatISTDateTime } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, WAREHOUSE_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { PageTransition } from "@/components/ui/Motion";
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
  const [lineInputs, setLineInputs] = useState<
    Record<string, { accepted: number; damaged: number }>
  >({});
  const [receiptNotes, setReceiptNotes] = useState("");
  const [closing, setClosing] = useState<InboundShipment | null>(null);
  const [closeReason, setCloseReason] = useState("");

  const { data, isLoading } = useQuery({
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
    onError: (err) =>
      toast(err instanceof Error ? err.message : "Could not record receipt.", "error"),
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
    onError: (err) =>
      toast(err instanceof Error ? err.message : "Could not complete shipment.", "error"),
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

  const shipments = data?.shipments ?? [];

  return (
    <PortalShell
      title="Incoming Stock Shipments"
      subtitle="Review, receive, inspect, and close seller inbound stock shipments"
      allowedRoles={["WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"]}
      navItems={WAREHOUSE_NAV}
    >
      <PageTransition className="space-y-4">
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-40 w-full rounded-[16px]" />
            <Skeleton className="h-40 w-full rounded-[16px]" />
          </div>
        ) : shipments.length === 0 ? (
          <EmptyState
            icon={Truck}
            title="No incoming stock shipments"
            description="Seller stock shipment requests assigned to your warehouse will appear here."
          />
        ) : (
          shipments.map((s) => {
            const totalExpected = s.items.reduce((sum, i) => sum + i.expectedQty, 0);
            const totalReceived = s.items.reduce((sum, i) => sum + i.receivedQty, 0);
            const pct =
              totalExpected > 0 ? Math.min(100, Math.round((totalReceived / totalExpected) * 100)) : 0;

            return (
              <div key={s.id} className="ms-card p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-heading text-[18px] font-bold text-[#101828] ms-num">
                        {s.shipmentRef}
                      </span>
                      <span className="text-[14px] font-semibold text-[#344054]">
                        {s.seller.storeName}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[13px] font-medium text-[#5B45F5] bg-[#EEF0FF] px-2.5 py-0.5 rounded-full">
                        <Warehouse className="h-3.5 w-3.5" />
                        {s.warehouse.code}
                      </span>
                    </div>
                    <p className="text-[13px] text-[#64748B] ms-num">
                      {formatISTDateTime(s.createdAt)}
                      {s.carrierRef ? ` · Carrier Ref: ${s.carrierRef}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Badge status={s.status}>{s.status}</Badge>
                    {s.status === "REQUESTED" && (
                      <>
                        <Button
                          size="sm"
                          loading={reviewMutation.isPending}
                          onClick={() => reviewMutation.mutate({ id: s.id, decision: "APPROVED" })}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          loading={reviewMutation.isPending}
                          onClick={() => reviewMutation.mutate({ id: s.id, decision: "REJECTED" })}
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </Button>
                      </>
                    )}
                    {["APPROVED", "IN_TRANSIT", "PARTIALLY_RECEIVED"].includes(s.status) && (
                      <Button size="sm" onClick={() => openReceiveModal(s)}>
                        <PackageCheck className="h-3.5 w-3.5" /> Receive & Inspect
                      </Button>
                    )}
                    {s.status === "PARTIALLY_RECEIVED" && (
                      <Button size="sm" variant="outline" onClick={() => setClosing(s)}>
                        Complete Receiving
                      </Button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-[12.5px] text-[#64748B] ms-num">
                    <span>Receipt progress</span>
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
                  {s.items.map((i) => {
                    const remaining = i.expectedQty - i.receivedQty;
                    return (
                      <div
                        key={i.id}
                        className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-semibold text-[14.5px] text-[#101828]">
                            {i.variant.product.name}
                          </p>
                          <p className="text-[13px] text-[#64748B] ms-num">
                            {i.variant.title} · SKU: {i.variant.sku}
                          </p>
                        </div>
                        <div className="grid grid-cols-5 gap-2 text-center ms-num">
                          <div className="rounded-[8px] bg-white px-2 py-1.5 border border-[#E2E8F0]">
                            <p className="text-[11px] text-[#64748B]">Expected</p>
                            <p className="font-bold text-[14px] text-[#101828]">{i.expectedQty}</p>
                          </div>
                          <div className="rounded-[8px] bg-white px-2 py-1.5 border border-[#E2E8F0]">
                            <p className="text-[11px] text-[#64748B]">Received</p>
                            <p className="font-bold text-[14px] text-[#101828]">{i.receivedQty}</p>
                          </div>
                          <div className="rounded-[8px] bg-white px-2 py-1.5 border border-[#E2E8F0]">
                            <p className="text-[11px] text-[#64748B]">Accepted</p>
                            <p className="font-bold text-[14px] text-[#059669]">{i.acceptedQty}</p>
                          </div>
                          <div className="rounded-[8px] bg-white px-2 py-1.5 border border-[#E2E8F0]">
                            <p className="text-[11px] text-[#64748B]">Damaged</p>
                            <p className="font-bold text-[14px] text-[#DC2626]">{i.damagedQty}</p>
                          </div>
                          <div className="rounded-[8px] bg-white px-2 py-1.5 border border-[#E2E8F0]">
                            <p className="text-[11px] text-[#64748B]">Remaining</p>
                            <p className="font-bold text-[14px] text-[#5B45F5]">{remaining}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </PageTransition>

      <Dialog
        open={!!receiving}
        onClose={() => setReceiving(null)}
        title={`Receive & Inspect — ${receiving?.shipmentRef ?? ""}`}
        subtitle="Record accepted sellable units and damaged quarantine units atomically"
        maxWidth="max-w-xl"
      >
        {receiving && (
          <div className="space-y-4">
            {receiving.items.map((item) => {
              const rem = item.expectedQty - item.receivedQty;
              const val = lineInputs[item.id] ?? { accepted: rem, damaged: 0 };
              const entered = val.accepted + val.damaged;
              const invalid = entered > rem || val.accepted < 0 || val.damaged < 0;
              return (
                <div
                  key={item.id}
                  className="rounded-[14px] bg-[#F8FAFC] p-4 border border-[#E2E8F0] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[15px] text-[#101828]">
                        {item.variant.product.name}
                      </p>
                      <p className="text-[13px] text-[#64748B] ms-num">
                        SKU: {item.variant.sku} · Expected: {item.expectedQty} · Previously received:{" "}
                        {item.receivedQty}
                      </p>
                    </div>
                    <Badge tone={invalid ? "danger" : "info"}>Remaining: {rem}</Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  <p className="text-[12.5px] text-[#64748B] ms-num">
                    Total being recorded: <strong className="text-[#101828]">{entered}</strong> /{" "}
                    {rem} remaining
                    {invalid && (
                      <span className="text-[#DC2626] font-semibold ml-2">
                        Exceeds remaining quantity
                      </span>
                    )}
                  </p>
                </div>
              );
            })}
            <Input
              label="Inspection Notes (optional)"
              value={receiptNotes}
              onChange={(e) => setReceiptNotes(e.target.value)}
              placeholder="Condition notes, seal number, or carton count"
            />
            <Button
              className="w-full"
              size="lg"
              loading={receiveMutation.isPending}
              onClick={() => receiveMutation.mutate()}
            >
              Confirm Stock Receipt
            </Button>
          </div>
        )}
      </Dialog>

      <Dialog
        open={!!closing}
        onClose={() => setClosing(null)}
        title="Complete Partial Shipment"
        subtitle="Close remaining open units as missing with a discrepancy reason"
      >
        <div className="space-y-4">
          <p className="text-[14px] text-[#64748B]">
            Unreceived units will be recorded as missing. Enter a discrepancy reason.
          </p>
          <Input
            label="Discrepancy Reason"
            value={closeReason}
            onChange={(e) => setCloseReason(e.target.value)}
            placeholder="e.g., 5 units short-shipped by carrier"
          />
          <Button
            className="w-full"
            size="lg"
            loading={completeMutation.isPending}
            onClick={() => completeMutation.mutate()}
          >
            Close Receiving
          </Button>
        </div>
      </Dialog>
    </PortalShell>
  );
}
