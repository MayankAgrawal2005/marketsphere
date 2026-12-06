"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Package } from "lucide-react";
import { formatINR, formatISTDateTime } from "@marketsphere/shared";
import { apiPaginated } from "@/lib/api";
import { PortalShell, ACCOUNT_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";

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
    items: { id: string; productNameSnapshot: string; quantity: number }[];
  }[];
}

export default function CustomerOrdersPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["orders", "my"],
    queryFn: () => apiPaginated<OrderSummary>("/orders/my?limit=20"),
  });

  const orders = data?.items ?? [];

  return (
    <PortalShell title="My Account" subtitle="Track orders, returns, and support requests" navItems={ACCOUNT_NAV}>
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">Order History</h2>
        {isLoading ? (
          <p className="text-sm text-slate-500">Loading orders...</p>
        ) : orders.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No orders yet"
            description="When you place an order on MarketSphere, you can track its fulfillment and delivery here."
            action={
              <Link href="/products">
                <Button>Start Shopping</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            {orders.map((order) => (
              <Link
                key={order.id}
                href={`/account/orders/${order.id}`}
                className="block rounded-2xl bg-white p-5 border border-slate-200 hover:border-indigo-300 transition-colors"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <p className="font-bold text-slate-900">{order.orderNumber}</p>
                    <p className="text-xs text-slate-500">{formatISTDateTime(order.createdAt)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge status={order.paymentStatus}>{order.paymentStatus.replaceAll("_", " ")}</Badge>
                    <Badge status={order.status}>{order.status.replaceAll("_", " ")}</Badge>
                    <span className="font-bold text-slate-900 ml-2">{formatINR(order.totalPaise)}</span>
                  </div>
                </div>
                <div className="pt-3 text-sm text-slate-600 space-y-1">
                  {order.sellerGroups.map((g) => (
                    <p key={g.id}>
                      <span className="font-medium text-slate-800">{g.seller.storeName}:</span>{" "}
                      {g.items.map((i) => `${i.productNameSnapshot} × ${i.quantity}`).join(", ")}
                    </p>
                  ))}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </PortalShell>
  );
}
