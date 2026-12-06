"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Search, Truck } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

export default function SellerInventoryPage() {
  const [search, setSearch] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["seller", "inventory"],
    queryFn: () =>
      apiRequest<{
        balances: {
          id: string;
          onHandQty: number;
          reservedQty: number;
          committedQty: number;
          availableQty: number;
          quarantinedQty: number;
          warehouse: { code: string; name: string };
          variant: { sku: string; title: string; product: { name: string } };
        }[];
      }>("/inventory/balances"),
  });

  const filtered = (data?.balances ?? []).filter((b) => {
    const matchesSearch =
      !search.trim() ||
      b.variant.product.name.toLowerCase().includes(search.toLowerCase()) ||
      b.variant.sku.toLowerCase().includes(search.toLowerCase());
    const matchesLow = !lowStockOnly || b.availableQty <= 5;
    return matchesSearch && matchesLow;
  });

  return (
    <PortalShell
      title="Seller Inventory"
      subtitle="Read-only warehouse stock balances across fulfillment hubs"
      allowedRoles={["SELLER"]}
      navItems={SELLER_NAV}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="relative w-64">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU or product..."
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-sm"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
                className="rounded border-slate-300"
              />
              Low stock only (≤ 5)
            </label>
          </div>
          <Link href="/seller/shipments">
            <Button size="sm">
              <Truck className="h-4 w-4" /> Send Stock to Warehouse
            </Button>
          </Link>
        </div>

        {isLoading ? (
          <p className="text-sm text-slate-500">Loading inventory...</p>
        ) : (
          <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Product / SKU</th>
                  <th className="px-4 py-3">Warehouse</th>
                  <th className="px-4 py-3">On Hand</th>
                  <th className="px-4 py-3">Reserved</th>
                  <th className="px-4 py-3">Committed</th>
                  <th className="px-4 py-3">Available</th>
                  <th className="px-4 py-3">Quarantined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{b.variant.product.name}</p>
                      <p className="text-xs text-slate-500">
                        {b.variant.sku} · {b.variant.title}
                      </p>
                    </td>
                    <td className="px-4 py-3">{b.warehouse.code}</td>
                    <td className="px-4 py-3">{b.onHandQty}</td>
                    <td className="px-4 py-3">{b.reservedQty}</td>
                    <td className="px-4 py-3">{b.committedQty}</td>
                    <td className="px-4 py-3">
                      <span className="font-bold text-indigo-700 mr-2">{b.availableQty}</span>
                      {b.availableQty === 0 && <Badge tone="danger">Out</Badge>}
                      {b.availableQty > 0 && b.availableQty <= 5 && <Badge tone="warning">Low</Badge>}
                    </td>
                    <td className="px-4 py-3 text-rose-600">{b.quarantinedQty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PortalShell>
  );
}
