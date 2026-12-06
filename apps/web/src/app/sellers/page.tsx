"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Store, ArrowRight } from "lucide-react";
import { apiRequest } from "@/lib/api";

interface SellerItem {
  id: string;
  storeName: string;
  slug: string;
  description?: string | null;
  _count: { products: number };
}

export default function SellersDirectoryPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["sellers", "public"],
    queryFn: () => apiRequest<{ sellers: SellerItem[] }>("/sellers"),
  });

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Verified Marketplace Sellers</h1>
        <p className="text-sm text-slate-600">Explore independent Indian brands selling on MarketSphere.</p>
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-500">Loading sellers...</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {(data?.sellers ?? []).map((seller) => (
            <Link
              key={seller.id}
              href={`/sellers/${seller.slug}`}
              className="rounded-2xl bg-white p-6 border border-slate-200 hover:border-indigo-300 hover:shadow-sm transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center gap-2.5 text-indigo-600 mb-3">
                  <Store className="h-5 w-5" />
                  <span className="text-xs font-semibold uppercase tracking-wider">Verified Store</span>
                </div>
                <h2 className="text-lg font-bold text-slate-900">{seller.storeName}</h2>
                <p className="mt-2 text-sm text-slate-600 line-clamp-3">{seller.description}</p>
              </div>
              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-sm">
                <span className="text-slate-500">{seller._count.products} active products</span>
                <span className="font-medium text-indigo-600 inline-flex items-center gap-1">
                  Visit store <ArrowRight className="h-4 w-4" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
