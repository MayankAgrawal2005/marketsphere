"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatINR, formatISTDateTime } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export default function SellerOrdersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["seller", "orders"],
    queryFn: () =>
      apiRequest<{
        orderGroups: {
          id: string;
          status: string;
          totalPaise: number;
          order: { orderNumber: string; paymentStatus: string; createdAt: string };
          items: { id: string; productNameSnapshot: string; quantity: number }[];
        }[];
      }>("/orders/seller"),
  });

  const processMutation = useMutation({
    mutationFn: (groupId: string) =>
      apiRequest(`/orders/seller-groups/${groupId}/process`, { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["seller", "orders"] });
      toast("Order marked as processing for warehouse fulfillment.", "success");
    },
  });

  return (
    <PortalShell title="Seller Orders" allowedRoles={["SELLER"]} navItems={SELLER_NAV}>
      {isLoading ? (
        <p className="text-sm text-slate-500">Loading orders...</p>
      ) : (
        <div className="space-y-3">
          {(data?.orderGroups ?? []).map((g) => (
            <div key={g.id} className="rounded-2xl bg-white p-5 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-bold text-slate-900">{g.order.orderNumber}</p>
                <p className="text-xs text-slate-500">{formatISTDateTime(g.order.createdAt)}</p>
                <p className="text-sm text-slate-700 mt-1">
                  {g.items.map((i) => `${i.productNameSnapshot} × ${i.quantity}`).join(", ")}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Badge status={g.status}>{g.status.replaceAll("_", " ")}</Badge>
                <span className="font-bold text-slate-900">{formatINR(g.totalPaise)}</span>
                {g.status === "CONFIRMED" && g.order.paymentStatus === "SUCCEEDED" && (
                  <Button size="sm" onClick={() => processMutation.mutate(g.id)}>
                    Mark Processing
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </PortalShell>
  );
}
