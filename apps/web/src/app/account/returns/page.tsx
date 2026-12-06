"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { RotateCcw, Package } from "lucide-react";
import { formatINR, formatISTDateTime } from "@marketsphere/shared";
import { apiRequest, resolveImageUrl } from "@/lib/api";
import { PortalShell, ACCOUNT_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { PageTransition } from "@/components/ui/Motion";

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
          items: {
            id: string;
            quantity: number;
            refundAmountPaise: number;
            orderItem: {
              productNameSnapshot: string;
              variant?: { product?: { images?: { publicUrl: string }[] } };
            };
          }[];
          refunds: { id: string; amountPaise: number; status: string }[];
        }[];
      }>("/returns/my"),
  });

  return (
    <PortalShell
      title="Returns & Refunds"
      subtitle="Track return approvals, warehouse inspections, and refund payouts"
      navItems={ACCOUNT_NAV}
    >
      <PageTransition>
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-32 w-full rounded-[16px]" />
            <Skeleton className="h-32 w-full rounded-[16px]" />
          </div>
        ) : (data?.returns.length ?? 0) === 0 ? (
          <EmptyState
            icon={RotateCcw}
            title="No return requests yet"
            description="Eligible delivered items can be returned within 7 days from Order Details."
          />
        ) : (
          <div className="space-y-4">
            {data!.returns.map((rr) => (
              <div key={rr.id} className="ms-card p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                  <div>
                    <p className="font-heading text-[17px] font-bold text-[#101828] ms-num">
                      Order {rr.order.orderNumber}
                    </p>
                    <p className="text-[13px] text-[#64748B] ms-num">
                      {formatISTDateTime(rr.createdAt)}
                    </p>
                  </div>
                  <Badge status={rr.status}>{rr.status}</Badge>
                </div>
                <p className="text-[14.5px] text-[#344054]">
                  <strong className="text-[#101828]">Reason:</strong> {rr.reason}
                </p>
                <div className="space-y-2 pt-1">
                  {rr.items.map((i) => {
                    const thumb = resolveImageUrl(
                      i.orderItem.variant?.product?.images?.[0]?.publicUrl
                    );
                    return (
                      <div
                        key={i.id}
                        className="flex items-center justify-between gap-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] p-2.5"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-11 w-11 rounded-[8px] bg-white border border-[#E2E8F0] overflow-hidden shrink-0 flex items-center justify-center">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={i.orderItem.productNameSnapshot}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Package className="h-4 w-4 text-slate-300" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-[14px] text-[#101828] truncate">
                              {i.orderItem.productNameSnapshot}
                            </p>
                            <p className="text-[12.5px] text-[#64748B] ms-num">Qty {i.quantity}</p>
                          </div>
                        </div>
                        <span className="text-[13.5px] font-semibold text-[#101828] ms-num">
                          Refundable: {formatINR(i.refundAmountPaise)}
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
