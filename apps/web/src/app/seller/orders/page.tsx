"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Package, ShoppingBag } from "lucide-react";
import { formatINR, formatISTDateTime } from "@marketsphere/shared";
import { apiRequest, resolveImageUrl } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { PageTransition } from "@/components/ui/Motion";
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
          items: {
            id: string;
            productNameSnapshot: string;
            quantity: number;
            variant?: { product?: { images?: { publicUrl: string }[] } };
          }[];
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

  const groups = data?.orderGroups ?? [];

  return (
    <PortalShell
      title="Seller Orders"
      subtitle="Review customer orders and mark confirmed orders for warehouse fulfillment"
      allowedRoles={["SELLER"]}
      navItems={SELLER_NAV}
    >
      <PageTransition>
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-28 w-full rounded-[16px]" />
            <Skeleton className="h-28 w-full rounded-[16px]" />
          </div>
        ) : groups.length === 0 ? (
          <EmptyState
            icon={ShoppingBag}
            title="No orders yet"
            description="Orders containing your products will appear here once customers check out."
          />
        ) : (
          <div className="space-y-4">
            {groups.map((g) => (
              <div key={g.id} className="ms-card p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                  <div>
                    <p className="font-heading text-[17px] font-bold text-[#101828] ms-num">
                      {g.order.orderNumber}
                    </p>
                    <p className="text-[13px] text-[#64748B] ms-num">
                      {formatISTDateTime(g.order.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Badge status={g.order.paymentStatus}>{g.order.paymentStatus}</Badge>
                    <Badge status={g.status}>{g.status}</Badge>
                    <span className="font-heading text-[17px] font-bold text-[#101828] ms-num ml-1">
                      {formatINR(g.totalPaise)}
                    </span>
                    {g.status === "CONFIRMED" && g.order.paymentStatus === "SUCCEEDED" && (
                      <Button size="sm" onClick={() => processMutation.mutate(g.id)}>
                        Mark Processing
                      </Button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  {g.items.map((i) => {
                    const thumb = resolveImageUrl(i.variant?.product?.images?.[0]?.publicUrl);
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
                        <span className="text-[14px] font-medium text-[#101828]">
                          {i.productNameSnapshot}{" "}
                          <span className="text-[#64748B] ms-num">× {i.quantity}</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </PageTransition>
    </PortalShell>
  );
}
