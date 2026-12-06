"use client";

import React, { Suspense, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Search, SlidersHorizontal, RotateCcw } from "lucide-react";
import { apiPaginated, apiRequest } from "@/lib/api";
import { ProductCard, type ProductSummary } from "@/components/ui/ProductCard";
import { ProductGridSkeleton } from "@/components/ui/Skeleton";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageTransition, StaggerGrid, StaggerItem } from "@/components/ui/Motion";

function ProductsCatalogContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [searchInput, setSearchInput] = useState(searchParams.get("search") ?? "");
  const page = Number(searchParams.get("page")) || 1;
  const category = searchParams.get("category") ?? "";
  const seller = searchParams.get("seller") ?? "";
  const sort = searchParams.get("sort") ?? "popular";
  const inStock = searchParams.get("inStock") === "true";

  const hasActiveFilters = Boolean(searchParams.get("search") || category || seller || inStock || sort !== "popular");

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
    queryFn: () =>
      apiRequest<{ categories: { id: string; name: string; slug: string }[] }>("/categories"),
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
    <PageTransition className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PageHeader
        title="Marketplace Catalog"
        subtitle={
          data
            ? `${data.total.toLocaleString("en-IN")} verified products available`
            : "Browse curated listings from verified Indian sellers"
        }
        actions={
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateParams({ search: searchInput.trim() || null });
            }}
            className="flex gap-2 w-full sm:w-auto"
          >
            <div className="relative flex-1 sm:w-72">
              <Search className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search products, brands..."
                className="w-full h-10 pl-10 pr-3.5 rounded-[10px] border border-[#E2E8F0] bg-white text-[14.5px] text-[#101828] focus:outline-none focus:ring-2 focus:ring-[#5B45F5]/25 focus:border-[#5B45F5]"
              />
            </div>
            <Button type="submit">Search</Button>
          </form>
        }
      />

      {/* Filters bar */}
      <div className="ms-card p-4 flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-[#64748B] pr-1">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#5B45F5]" />
          Filters
        </span>

        <select
          value={category}
          onChange={(e) => updateParams({ category: e.target.value || null })}
          aria-label="Filter by category"
          className="h-10 rounded-[10px] border border-[#E2E8F0] bg-white px-3.5 text-[14px] text-[#101828] focus:outline-none focus:ring-2 focus:ring-[#5B45F5]/25 focus:border-[#5B45F5]"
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
          className="h-10 rounded-[10px] border border-[#E2E8F0] bg-white px-3.5 text-[14px] text-[#101828] focus:outline-none focus:ring-2 focus:ring-[#5B45F5]/25 focus:border-[#5B45F5]"
        >
          <option value="popular">Most Popular</option>
          <option value="newest">Newest</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="rating">Highest Rated</option>
        </select>

        <label className="inline-flex items-center gap-2 text-[14px] font-medium text-[#344054] cursor-pointer px-2">
          <input
            type="checkbox"
            checked={inStock}
            onChange={(e) => updateParams({ inStock: e.target.checked ? "true" : null })}
            className="h-4 w-4 rounded border-slate-300 text-[#5B45F5] focus:ring-[#5B45F5]"
          />
          In stock only
        </label>

        {hasActiveFilters && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={() => {
              setSearchInput("");
              router.push("/products");
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset filters
          </Button>
        )}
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
            <Button
              variant="outline"
              onClick={() => {
                setSearchInput("");
                router.push("/products");
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <>
          <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {data!.items.map((product) => (
              <StaggerItem key={product.id}>
                <ProductCard product={product} />
              </StaggerItem>
            ))}
          </StaggerGrid>
          <Pagination
            page={data!.page}
            totalPages={data!.totalPages}
            onPageChange={(nextPage) => updateParams({ page: String(nextPage) })}
          />
        </>
      )}
    </PageTransition>
  );
}

export default function ProductsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
          <ProductGridSkeleton count={8} />
        </div>
      }
    >
      <ProductsCatalogContent />
    </Suspense>
  );
}
