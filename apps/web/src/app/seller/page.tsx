"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Plus, Truck, Upload, ShoppingBag } from "lucide-react";
import { formatINR } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";

export default function SellerOverviewPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["seller", "overview"],
    queryFn: () =>
      apiRequest<{
        metrics: {
          sellerStatus: string;
          productsCount: number;
          activeProducts: number;
          outOfStockProducts: number;
          lowStockProducts: number;
          incomingQty: number;
          paidOrdersCount: number;
          awaitingFulfillmentCount: number;
          deliveredOrdersCount: number;
          grossSalesPaise: number;
          commissionPaise: number;
          refundAdjustPaise: number;
          netProceedsPaise: number;
          pendingSettlementPaise: number;
          openReturns: number;
        };
      }>("/reports/seller/overview"),
  });

  const m = data?.metrics;

  return (
    <PortalShell
      title="Seller Overview"
      subtitle="Monitor catalog health, inbound stock, orders, and settlements"
      allowedRoles={["SELLER"]}
      navItems={SELLER_NAV}
    >
      <div className="space-y-6">
        {m && m.sellerStatus !== "APPROVED" && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900 flex items-center justify-between">
            <span>
              {m.sellerStatus === "PENDING"
                ? "Your seller application is under review. You can publish products and send stock once approved."
                : m.sellerStatus === "REJECTED"
                ? "Your seller application was not approved. Please review store details and contact support."
                : "Your seller account is currently suspended. Existing historical orders remain accessible."}
            </span>
            <Badge status={m.sellerStatus}>{m.sellerStatus}</Badge>
          </div>
        )}

        {/* Quick Actions */}
        <div className="flex flex-wrap gap-3">
          <Link
            href="/seller/products"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Add Product
          </Link>
          <Link
            href="/seller/shipments"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
          >
            <Truck className="h-4 w-4" /> Send Stock to Warehouse
          </Link>
          <Link
            href="/seller/imports"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-4 w-4" /> Bulk CSV Import
          </Link>
          <Link
            href="/seller/orders"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ShoppingBag className="h-4 w-4" /> View Orders
          </Link>
        </div>

        {isLoading ? (
          <p className="text-sm text-slate-500">Loading store metrics...</p>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="rounded-2xl bg-white p-4 border border-slate-200">
                <p className="text-xs text-slate-500">Products (Active)</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {m?.productsCount ?? 0}{" "}
                  <span className="text-xs font-normal text-slate-500">({m?.activeProducts ?? 0})</span>
                </p>
              </div>
              <div className="rounded-2xl bg-white p-4 border border-slate-200">
                <p className="text-xs text-slate-500">Out of Stock</p>
                <p className="text-2xl font-bold text-rose-600 mt-1">{m?.outOfStockProducts ?? 0}</p>
              </div>
              <div className="rounded-2xl bg-white p-4 border border-slate-200">
                <p className="text-xs text-slate-500">Low Stock</p>
                <p className="text-2xl font-bold text-amber-600 mt-1">{m?.lowStockProducts ?? 0}</p>
              </div>
              <div className="rounded-2xl bg-white p-4 border border-slate-200">
                <p className="text-xs text-slate-500">Incoming Stock</p>
                <p className="text-2xl font-bold text-indigo-600 mt-1">{m?.incomingQty ?? 0}</p>
              </div>
              <div className="rounded-2xl bg-white p-4 border border-slate-200">
                <p className="text-xs text-slate-500">Open Returns</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{m?.openReturns ?? 0}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl bg-white p-5 border border-slate-200">
                <p className="text-xs text-slate-500">Paid Orders / Awaiting</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {m?.paidOrdersCount ?? 0}{" "}
                  <span className="text-sm font-normal text-amber-700">
                    ({m?.awaitingFulfillmentCount ?? 0} pending)
                  </span>
                </p>
              </div>
              <div className="rounded-2xl bg-white p-5 border border-slate-200">
                <p className="text-xs text-slate-500">Gross Sales</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{formatINR(m?.grossSalesPaise ?? 0)}</p>
              </div>
              <div className="rounded-2xl bg-white p-5 border border-slate-200">
                <p className="text-xs text-slate-500">Commission & Refunds</p>
                <p className="text-lg font-bold text-slate-700 mt-1">
                  -{formatINR((m?.commissionPaise ?? 0) + (m?.refundAdjustPaise ?? 0))}
                </p>
              </div>
              <div className="rounded-2xl bg-white p-5 border border-slate-200">
                <p className="text-xs text-slate-500">Net Proceeds (Pending)</p>
                <p className="text-2xl font-bold text-emerald-700 mt-1">
                  {formatINR(m?.netProceedsPaise ?? 0)}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pending payout: {formatINR(m?.pendingSettlementPaise ?? 0)}
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </PortalShell>
  );
}
