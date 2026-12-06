"use client";

import React, { Suspense, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Search, SlidersHorizontal } from "lucide-react";
import { apiPaginated, apiRequest } from "@/lib/api";
import { ProductCard, type ProductSummary } from "@/components/ui/ProductCard";
import { ProductGridSkeleton } from "@/components/ui/Skeleton";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";

function ProductsCatalogContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [searchInput, setSearchInput] = useState(searchParams.get("search") ?? "");
  const page = Number(searchParams.get("page")) || 1;
  const category = searchParams.get("category") ?? "";
  const seller = searchParams.get("seller") ?? "";
  const sort = searchParams.get("sort") ?? "popular";
  const inStock = searchParams.get("inStock") === "true";

  const updateParams = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    if (!("page" in updates)) next.delete("page");
    router.push(`/products?${next.toString()}`);
  };

  const { data: catData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiRequest<{ categories: { id: string; name: string; slug: string }[] }>("/categories"),
  });

  const queryString = new URLSearchParams({
    page: String(page),
    limit: "12",
    sort,
    ...(searchParams.get("search") ? { search: searchParams.get("search")! } : {}),
    ...(category ? { category } : {}),
    ...(seller ? { seller } : {}),
    ...(inStock ? { inStock: "true" } : {}),
  }).toString();

  const { data, isLoading, isError } = useQuery({
    queryKey: ["products", "list", queryString],
    queryFn: () => apiPaginated<ProductSummary>(`/catalog/products?${queryString}`),
  });

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Marketplace Catalog</h1>
          <p className="text-sm text-slate-600">
            {data ? `${data.total} products found` : "Browse verified listings"}
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateParams({ search: searchInput.trim() || null });
          }}
          className="flex gap-2 w-full md:w-auto"
        >
          <div className="relative flex-1 md:w-72">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search products..."
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-sm"
            />
          </div>
          <Button type="submit">Search</Button>
        </form>
      </div>

      {/* Filters bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 border border-slate-200">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Filters
        </span>

        <select
          value={category}
          onChange={(e) => updateParams({ category: e.target.value || null })}
          aria-label="Filter by category"
          className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All Categories</option>
          {(catData?.categories ?? []).map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={sort}
          onChange={(e) => updateParams({ sort: e.target.value })}
          aria-label="Sort products"
          className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="popular">Most Popular</option>
          <option value="newest">Newest</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="rating">Highest Rated</option>
        </select>

        <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer ml-auto">
          <input
            type="checkbox"
            checked={inStock}
            onChange={(e) => updateParams({ inStock: e.target.checked ? "true" : null })}
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          In stock only
        </label>
      </div>

      {isLoading ? (
        <ProductGridSkeleton count={8} />
      ) : isError ? (
        <EmptyState
          icon={Search}
          title="Could not load products"
          description="We couldn't load the catalog right now. Please try again."
        />
      ) : (data?.items.length ?? 0) === 0 ? (
        <EmptyState
          icon={Search}
          title="No matching products"
          description="Try clearing some filters or searching for another term."
          action={
            <Button variant="outline" onClick={() => router.push("/products")}>
              Reset Filters
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {data!.items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
          <Pagination
            page={data!.page}
            totalPages={data!.totalPages}
            onPageChange={(nextPage) => updateParams({ page: String(nextPage) })}
          />
        </>
      )}
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-7xl p-8"><ProductGridSkeleton count={8} /></div>}>
      <ProductsCatalogContent />
    </Suspense>
  );
}
