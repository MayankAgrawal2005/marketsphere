"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { formatINR, formatISTDateTime } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, ACCOUNT_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";

export default function CustomerReturnsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["returns", "my"],
    queryFn: () =>
      apiRequest<{
        returns: {
          id: string;
          status: string;
          reason: string;
          createdAt: string;
          order: { orderNumber: string };
          items: { id: string; quantity: number; refundAmountPaise: number; orderItem: { productNameSnapshot: string } }[];
          refunds: { id: string; amountPaise: number; status: string }[];
        }[];
      }>("/returns/my"),
  });

  return (
    <PortalShell title="Returns & Refunds" navItems={ACCOUNT_NAV}>
      {isLoading ? (
        <p className="text-sm text-slate-500">Loading returns...</p>
      ) : (data?.returns.length ?? 0) === 0 ? (
        <div className="rounded-2xl bg-white p-8 border border-slate-200 text-sm text-slate-600">
          You have no return requests. Eligible delivered items can be returned within 7 days from Order Details.
        </div>
      ) : (
        <div className="space-y-4">
          {data!.returns.map((rr) => (
            <div key={rr.id} className="rounded-2xl bg-white p-5 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-bold text-slate-900">Order {rr.order.orderNumber}</p>
                  <p className="text-xs text-slate-500">{formatISTDateTime(rr.createdAt)}</p>
                </div>
                <Badge status={rr.status}>{rr.status.replaceAll("_", " ")}</Badge>
              </div>
              <p className="text-sm text-slate-600">Reason: {rr.reason}</p>
              <div className="text-xs text-slate-700 space-y-1 pt-2 border-t border-slate-100">
                {rr.items.map((i) => (
                  <p key={i.id}>
                    {i.orderItem.productNameSnapshot} × {i.quantity} — Refundable:{" "}
                    {formatINR(i.refundAmountPaise)}
                  </p>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </PortalShell>
  );
}
