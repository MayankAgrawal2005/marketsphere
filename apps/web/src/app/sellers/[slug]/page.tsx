"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Store } from "lucide-react";
import { apiPaginated, apiRequest } from "@/lib/api";
import { ProductCard, type ProductSummary } from "@/components/ui/ProductCard";
import { ProductGridSkeleton } from "@/components/ui/Skeleton";

export default function SellerStorefrontPage() {
  const { slug } = useParams<{ slug: string }>();

  const { data: sellerData } = useQuery({
    queryKey: ["seller", slug],
    queryFn: () =>
      apiRequest<{ seller: { id: string; storeName: string; slug: string; description: string } }>(
        `/sellers/store/${slug}`
      ),
  });

  const { data: prodData, isLoading } = useQuery({
    queryKey: ["products", "seller", slug],
    queryFn: () => apiPaginated<ProductSummary>(`/catalog/products?seller=${slug}&limit=24`),
  });

  const seller = sellerData?.seller;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {seller && (
        <div className="rounded-2xl bg-white p-6 sm:p-8 border border-slate-200 flex items-start gap-4">
          <div className="p-3 rounded-2xl bg-indigo-50 text-indigo-600">
            <Store className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{seller.storeName}</h1>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">{seller.description}</p>
          </div>
        </div>
      )}

      {isLoading ? (
        <ProductGridSkeleton count={8} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {(prodData?.items ?? []).map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
