"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Package, Search, ArrowRight, Store } from "lucide-react";
import { formatINR, formatISTDateTime } from "@marketsphere/shared";
import { apiPaginated, resolveImageUrl } from "@/lib/api";
import { PortalShell, ACCOUNT_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { PageTransition } from "@/components/ui/Motion";

interface OrderSummary {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  totalPaise: number;
  createdAt: string;
  sellerGroups: {
    id: string;
    seller: { storeName: string };
    items: {
      id: string;
      productNameSnapshot: string;
      quantity: number;
      variant?: { product?: { images?: { publicUrl: string }[] } };
    }[];
  }[];
}

export default function CustomerOrdersPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["orders", "my"],
    queryFn: () => apiPaginated<OrderSummary>("/orders/my?limit=50"),
  });

  const orders = useMemo(() => {
    const all = data?.items ?? [];
    return all.filter((o) => {
      if (statusFilter && o.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchOrder = o.orderNumber.toLowerCase().includes(q);
        const matchProduct = o.sellerGroups.some((g) =>
          g.items.some((i) => i.productNameSnapshot.toLowerCase().includes(q))
        );
        return matchOrder || matchProduct;
      }
      return true;
    });
  }, [data, search, statusFilter]);

  return (
    <PortalShell
      title="My Account"
      subtitle="Track orders, returns, and support requests"
      navItems={ACCOUNT_NAV}
    >
      <PageTransition className="space-y-5">
        <div className="ms-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by order number or product..."
              className="w-full h-10 pl-10 pr-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-[14.5px] text-[#101828] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#5B45F5]/25 focus:border-[#5B45F5]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter orders by status"
            className="h-10 rounded-[10px] border border-[#E2E8F0] bg-white px-3.5 text-[14px] text-[#101828]"
          >
            <option value="">All Statuses</option>
            <option value="PENDING_PAYMENT">Payment pending</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="PROCESSING">Processing</option>
            <option value="SHIPPED">Shipped</option>
            <option value="DELIVERED">Delivered</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>

        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-32 w-full rounded-[16px]" />
            <Skeleton className="h-32 w-full rounded-[16px]" />
          </div>
        ) : orders.length === 0 ? (
          <EmptyState
            icon={Package}
            title={search || statusFilter ? "No matching orders" : "No orders yet"}
            description={
              search || statusFilter
                ? "Try clearing your search or status filter."
                : "When you place an order on MarketSphere, you can track its fulfillment and delivery here."
            }
            action={
              search || statusFilter ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("");
                  }}
                >
                  Clear Filters
                </Button>
              ) : (
                <Link href="/products">
                  <Button>Start Shopping</Button>
                </Link>
              )
            }
          />
        ) : (
          <div className="space-y-4">
            {orders.map((order) => {
              const totalItems = order.sellerGroups.reduce(
                (acc, g) => acc + g.items.reduce((s, i) => s + i.quantity, 0),
                0
              );
              return (
                <div
                  key={order.id}
                  className="ms-card p-5 hover:border-indigo-200 transition-all space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[#E2E8F0]">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <p className="font-heading text-[17px] font-bold text-[#101828] ms-num">
                          {order.orderNumber}
                        </p>
                        <span className="text-[13px] text-[#64748B] ms-num">
                          · {totalItems} {totalItems === 1 ? "item" : "items"}
                        </span>
                      </div>
                      <p className="text-[13px] text-[#64748B] mt-0.5 ms-num">
                        Placed {formatISTDateTime(order.createdAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge status={order.paymentStatus}>{order.paymentStatus}</Badge>
                      <Badge status={order.status}>{order.status}</Badge>
                      <span className="font-heading text-[18px] font-bold text-[#101828] ml-2 ms-num">
                        {formatINR(order.totalPaise)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-2">
                      {order.sellerGroups.map((g) => (
                        <div key={g.id} className="space-y-2">
                          <p className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#101828]">
                            <Store className="h-4 w-4 text-[#5B45F5]" />
                            {g.seller.storeName}
                          </p>
                          <div className="flex flex-wrap gap-2.5">
                            {g.items.map((item) => {
                              const thumb = resolveImageUrl(item.variant?.product?.images?.[0]?.publicUrl);
                              return (
                                <div
                                  key={item.id}
                                  className="inline-flex items-center gap-2.5 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] pr-3 p-1.5"
                                >
                                  <div className="h-9 w-9 rounded-[7px] bg-white border border-[#E2E8F0] overflow-hidden shrink-0 flex items-center justify-center">
                                    {thumb ? (
                                      <img
                                        src={thumb}
                                        alt={item.productNameSnapshot}
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      <Package className="h-4 w-4 text-slate-300" />
                                    )}
                                  </div>
                                  <span className="text-[13.5px] text-[#344054]">
                                    {item.productNameSnapshot}{" "}
                                    <span className="text-[#64748B] ms-num">× {item.quantity}</span>
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>

                    <Link href={`/account/orders/${order.id}`} className="shrink-0">
                      <Button variant="outline" size="sm">
                        View Details
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </PageTransition>
    </PortalShell>
  );
}
