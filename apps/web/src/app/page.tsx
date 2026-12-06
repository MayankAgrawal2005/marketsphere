"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ShieldCheck, Truck, RotateCcw, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { apiPaginated, apiRequest } from "@/lib/api";
import { ProductCard, type ProductSummary } from "@/components/ui/ProductCard";
import { ProductGridSkeleton } from "@/components/ui/Skeleton";

interface Category {
  id: string;
  name: string;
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

  const categories = (catData?.categories ?? []).slice(0, 8);
  const products = prodData?.items ?? [];
  const recommended = recData?.items ?? [];

  return (
    <div className="space-y-14 pb-12">
      {/* Hero Section */}
      <section className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-22">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="max-w-2xl space-y-5"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 border border-indigo-400/30 px-3 py-1 text-xs font-medium text-indigo-200">
              <Sparkles className="h-3.5 w-3.5" />
              Curated Indian Multi-Vendor Marketplace
            </span>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight">
              Quality essentials from verified independent sellers.
            </h1>
            <p className="text-base sm:text-lg text-slate-300">
              Discover electronics, home goods, fashion, and workspace gear with transparent pricing, real-time stock availability, and 7-day returns.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/products"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white hover:bg-indigo-500 transition-colors"
              >
                Shop Now
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/register?role=seller"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3 text-sm font-semibold text-white hover:bg-white/20 transition-colors"
              >
                Become a Seller
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Value Props */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="flex items-start gap-3 rounded-2xl bg-white p-5 border border-slate-200">
            <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 text-sm">Verified Sellers</h3>
              <p className="text-xs text-slate-600 mt-0.5">Every store is reviewed before listing products.</p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-2xl bg-white p-5 border border-slate-200">
            <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 text-sm">Free Delivery Over ₹999</h3>
              <p className="text-xs text-slate-600 mt-0.5">Tracked multi-warehouse fulfillment across India.</p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-2xl bg-white p-5 border border-slate-200">
            <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600">
              <RotateCcw className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 text-sm">7-Day Easy Returns</h3>
              <p className="text-xs text-slate-600 mt-0.5">Clear return window and fast refund tracking.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Categories */}
      {categories.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold text-slate-900">Shop by Category</h2>
            <Link href="/products" className="text-sm font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1">
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                href={`/products?category=${cat.slug}`}
                className="rounded-2xl bg-white p-5 border border-slate-200 hover:border-indigo-300 hover:shadow-sm transition-all"
              >
                <h3 className="font-semibold text-slate-900">{cat.name}</h3>
                <p className="text-xs text-slate-500 mt-1">
                  {cat._count?.products ?? 0} products
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Recommended for You */}
      {recommended.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                {recData?.mode === "personalized" ? "Recommended for You" : "Trending Picks"}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {recData?.mode === "personalized"
                  ? "Tailored from your recent browsing and interests"
                  : "Curated highlights from verified sellers"}
              </p>
            </div>
            <Link href="/products" className="text-sm font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1">
              Explore more <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {recommended.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* Popular Products */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-bold text-slate-900">Popular Products</h2>
          <Link href="/products" className="text-sm font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1">
            Browse catalog <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {isLoading ? (
          <ProductGridSkeleton count={8} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
