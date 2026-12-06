"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ShieldCheck, Truck, RotateCcw, Sparkles, Store, Layers } from "lucide-react";
import { motion } from "motion/react";
import { apiPaginated, apiRequest } from "@/lib/api";
import { ProductCard, type ProductSummary } from "@/components/ui/ProductCard";
import { ProductGridSkeleton } from "@/components/ui/Skeleton";
import { PageTransition, StaggerGrid, StaggerItem } from "@/components/ui/Motion";

interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  _count?: { products: number };
}

interface SellerItem {
  id: string;
  storeName: string;
  slug: string;
  description?: string | null;
  _count?: { products: number };
}

export default function HomePage() {
  const { data: catData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiRequest<{ categories: Category[] }>("/categories"),
  });

  const { data: prodData, isLoading } = useQuery({
    queryKey: ["products", "home"],
    queryFn: () => apiPaginated<ProductSummary>("/catalog/products?limit=8&sort=popular"),
  });

  const { data: recData } = useQuery({
    queryKey: ["recommendations", "home"],
    queryFn: () =>
      apiRequest<{ mode: string; items: (ProductSummary & { recommendationReason?: string })[] }>(
        "/recommendations?limit=4"
      ),
  });

  const { data: sellersData } = useQuery({
    queryKey: ["sellers", "home"],
    queryFn: () => apiPaginated<SellerItem>("/catalog/sellers?limit=4"),
  });

  const categories = (catData?.categories ?? []).slice(0, 8);
  const products = prodData?.items ?? [];
  const recommended = recData?.items ?? [];
  const sellers = sellersData?.items ?? [];

  return (
    <PageTransition className="space-y-16 pb-12">
      {/* Premium Light-Theme Hero Section */}
      <section className="relative overflow-hidden border-b border-[#E2E8F0] bg-gradient-to-br from-[#F5F7FB] via-[#EEF0FF]/75 to-white">
        <div
          className="pointer-events-none absolute -top-24 right-0 h-96 w-96 rounded-full bg-[#5B45F5]/10 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute bottom-0 left-1/4 h-72 w-72 rounded-full bg-sky-400/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="lg:col-span-7 space-y-6"
            >
              <span className="inline-flex items-center gap-2 rounded-full bg-white border border-indigo-200/80 px-3.5 py-1.5 text-[13px] font-semibold text-[#4338CA] shadow-xs">
                <Sparkles className="h-3.5 w-3.5 text-[#5B45F5]" />
                Curated Multi-Vendor Indian Marketplace
              </span>
              <h1 className="font-heading text-[40px] sm:text-[52px] font-extrabold text-[#101828] tracking-tight leading-[1.1]">
                Quality essentials from verified independent sellers.
              </h1>
              <p className="text-[16px] sm:text-[18px] text-[#475569] leading-relaxed max-w-2xl">
                Discover electronics, home goods, fashion, and workspace gear with transparent INR pricing, real-time warehouse stock, and 7-day easy returns.
              </p>
              <div className="flex flex-wrap gap-3.5 pt-1">
                <Link
                  href="/products"
                  className="inline-flex items-center gap-2 rounded-[12px] bg-[#5B45F5] px-7 py-3.5 text-[15px] font-semibold text-white hover:bg-[#4338CA] shadow-[0_6px_18px_-4px_rgba(91,69,245,0.45)] transition-all active:scale-[0.985]"
                >
                  Shop Now
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/register?role=seller"
                  className="inline-flex items-center gap-2 rounded-[12px] border border-[#E2E8F0] bg-white px-7 py-3.5 text-[15px] font-semibold text-[#101828] hover:border-indigo-200 hover:bg-[#EEF0FF]/40 transition-all shadow-xs"
                >
                  Become a Seller
                </Link>
              </div>
            </motion.div>

            {/* Subtle Glass Highlight Card */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.08 }}
              className="lg:col-span-5"
            >
              <div className="ms-glass-card rounded-[24px] p-6 sm:p-7 space-y-5 shadow-[0_20px_44px_-12px_rgba(16,24,40,0.1)]">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold uppercase tracking-wider text-[#5B45F5]">
                    Marketplace Promise
                  </span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[12px] font-semibold text-[#059669]">
                    Live Inventory
                  </span>
                </div>
                <div className="space-y-4">
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#EEF0FF] text-[#5B45F5]">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-heading font-semibold text-[15px] text-[#101828]">
                        Verified Independent Stores
                      </p>
                      <p className="text-[13.5px] text-[#64748B]">
                        Every seller is reviewed and approved before listing.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-emerald-50 text-[#059669]">
                      <Truck className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-heading font-semibold text-[15px] text-[#101828]">
                        Free Delivery Over ₹999
                      </p>
                      <p className="text-[13.5px] text-[#64748B]">
                        Tracked multi-warehouse fulfillment across India.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-amber-50 text-[#D97706]">
                      <RotateCcw className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-heading font-semibold text-[15px] text-[#101828]">
                        7-Day Easy Returns
                      </p>
                      <p className="text-[13.5px] text-[#64748B]">
                        Clear return inspection and transparent refund tracking.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Categories */}
      {categories.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-heading text-[24px] sm:text-[28px] font-bold text-[#101828]">
                Shop by Category
              </h2>
              <p className="text-[14.5px] text-[#64748B] mt-1">
                Explore curated departments across our marketplace
              </p>
            </div>
            <Link
              href="/products"
              className="text-[14px] font-semibold text-[#5B45F5] hover:text-[#4338CA] inline-flex items-center gap-1.5 shrink-0"
            >
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <StaggerGrid className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {categories.map((cat) => (
              <StaggerItem key={cat.id}>
                <Link
                  href={`/products?category=${cat.slug}`}
                  className="group flex items-start justify-between gap-3 rounded-[16px] bg-white p-5 border border-[#E2E8F0] shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:border-indigo-300 hover:shadow-[0_8px_20px_-6px_rgba(16,24,40,0.08)] hover:-translate-y-0.5 transition-all"
                >
                  <div className="min-w-0">
                    <h3 className="font-heading text-[16px] font-semibold text-[#101828] group-hover:text-[#5B45F5] transition-colors truncate">
                      {cat.name}
                    </h3>
                    <p className="text-[13px] text-[#64748B] mt-1 ms-num">
                      {cat._count?.products ?? 0} products
                    </p>
                  </div>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#EEF0FF] text-[#5B45F5] group-hover:bg-[#5B45F5] group-hover:text-white transition-colors">
                    <Layers className="h-4 w-4" />
                  </span>
                </Link>
              </StaggerItem>
            ))}
          </StaggerGrid>
        </section>
      )}

      {/* Recommended / Trending */}
      {recommended.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-heading text-[24px] sm:text-[28px] font-bold text-[#101828]">
                {recData?.mode === "personalized" ? "Recommended for You" : "Trending Picks"}
              </h2>
              <p className="text-[14.5px] text-[#64748B] mt-1">
                {recData?.mode === "personalized"
                  ? "Tailored from your recent browsing and interests"
                  : "Curated highlights from verified sellers"}
              </p>
            </div>
            <Link
              href="/products"
              className="text-[14px] font-semibold text-[#5B45F5] hover:text-[#4338CA] inline-flex items-center gap-1.5 shrink-0"
            >
              Explore more <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {recommended.map((product) => (
              <StaggerItem key={product.id}>
                <ProductCard product={product} />
              </StaggerItem>
            ))}
          </StaggerGrid>
        </section>
      )}

      {/* Popular Products */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-heading text-[24px] sm:text-[28px] font-bold text-[#101828]">
              Popular Products
            </h2>
            <p className="text-[14.5px] text-[#64748B] mt-1">
              Top-rated and in-stock selections ready for dispatch
            </p>
          </div>
          <Link
            href="/products"
            className="text-[14px] font-semibold text-[#5B45F5] hover:text-[#4338CA] inline-flex items-center gap-1.5 shrink-0"
          >
            Browse catalog <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {isLoading ? (
          <ProductGridSkeleton count={8} />
        ) : (
          <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {products.map((product) => (
              <StaggerItem key={product.id}>
                <ProductCard product={product} />
              </StaggerItem>
            ))}
          </StaggerGrid>
        )}
      </section>

      {/* Verified Sellers */}
      {sellers.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-heading text-[24px] sm:text-[28px] font-bold text-[#101828]">
                Verified Sellers
              </h2>
              <p className="text-[14.5px] text-[#64748B] mt-1">
                Shop directly from approved independent storefronts
              </p>
            </div>
            <Link
              href="/sellers"
              className="text-[14px] font-semibold text-[#5B45F5] hover:text-[#4338CA] inline-flex items-center gap-1.5 shrink-0"
            >
              All sellers <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {sellers.map((s) => (
              <Link
                key={s.id}
                href={`/sellers/${s.slug}`}
                className="group ms-card p-5 hover:border-indigo-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-6px_rgba(16,24,40,0.08)] transition-all space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#EEF0FF] text-[#5B45F5]">
                    <Store className="h-5 w-5" />
                  </span>
                  <span className="text-[12.5px] font-semibold text-[#059669] bg-emerald-50 px-2.5 py-0.5 rounded-full">
                    Verified
                  </span>
                </div>
                <div>
                  <h3 className="font-heading text-[17px] font-semibold text-[#101828] group-hover:text-[#5B45F5] transition-colors truncate">
                    {s.storeName}
                  </h3>
                  <p className="mt-1 text-[13.5px] text-[#64748B] line-clamp-2">
                    {s.description ?? "Approved MarketSphere seller storefront."}
                  </p>
                </div>
                {typeof s._count?.products === "number" && (
                  <p className="text-[12.5px] font-medium text-[#64748B] ms-num pt-1">
                    {s._count.products} active listings
                  </p>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}
    </PageTransition>
  );
}
