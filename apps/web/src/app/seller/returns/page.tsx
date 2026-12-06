"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { formatINR, formatISTDateTime } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";

export default function SellerReturnsPage() {
  const { data } = useQuery({
    queryKey: ["seller", "returns"],
    queryFn: () =>
      apiRequest<{
        returns: {
          id: string;
          status: string;
          reason: string;
          createdAt: string;
          order: { orderNumber: string };
          customer: { fullName: string };
          items: { id: string; quantity: number; refundAmountPaise: number; orderItem: { productNameSnapshot: string } }[];
        }[];
      }>("/returns"),
  });

  return (
    <PortalShell title="Seller Returns" allowedRoles={["SELLER"]} navItems={SELLER_NAV}>
      <div className="space-y-3">
        {(data?.returns.length ?? 0) === 0 ? (
          <div className="rounded-2xl bg-white p-8 border border-slate-200 text-sm text-slate-600">
            No return requests for your store yet.
          </div>
        ) : (
          data!.returns.map((r) => (
            <div key={r.id} className="rounded-2xl bg-white p-5 border border-slate-200 space-y-2">
              <div className="flex justify-between items-center">
                <p className="font-bold text-slate-900">
                  Order {r.order.orderNumber} — {r.customer.fullName}
                </p>
                <Badge status={r.status}>{r.status.replaceAll("_", " ")}</Badge>
              </div>
              <p className="text-xs text-slate-500">{formatISTDateTime(r.createdAt)}</p>
              <p className="text-sm text-slate-600">Reason: {r.reason}</p>
              <div className="text-xs text-slate-700 pt-2 border-t border-slate-100">
                {r.items.map((i) => (
                  <p key={i.id}>
                    {i.orderItem.productNameSnapshot} × {i.quantity} ({formatINR(i.refundAmountPaise)})
                  </p>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </PortalShell>
  );
}
