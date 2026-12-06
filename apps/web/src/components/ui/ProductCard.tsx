"use client";

import React from "react";
import Link from "next/link";
import { Star, ShoppingBag, Store } from "lucide-react";
import { formatINR } from "@marketsphere/shared";
import { resolveImageUrl } from "@/lib/api";
import { Badge } from "./Badge";

export interface ProductSummary {
  id: string;
  name: string;
  slug: string;
  avgRating: number;
  reviewCount: number;
  minPricePaise: number;
  compareAtPaise?: number | null;
  totalAvailableQty: number;
  category: { name: string; slug: string };
  seller: { storeName: string; slug: string };
  images: { publicUrl: string; altText?: string | null }[];
}

export function ProductCard({ product }: { product: ProductSummary }) {
  const coverUrl = resolveImageUrl(product.images[0]?.publicUrl);
  const inStock = product.totalAvailableQty > 0;
  const lowStock = inStock && product.totalAvailableQty <= 5;
  const hasDiscount =
    typeof product.compareAtPaise === "number" &&
    product.compareAtPaise > product.minPricePaise;
  const discountPct = hasDiscount
    ? Math.round(((product.compareAtPaise! - product.minPricePaise) / product.compareAtPaise!) * 100)
    : 0;

  return (
    <Link
      href={`/products/${product.slug}`}
      className="group flex flex-col rounded-[18px] bg-white border border-[#E2E8F0] overflow-hidden shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:shadow-[0_12px_28px_-6px_rgba(16,24,40,0.1)] hover:border-indigo-200 hover:-translate-y-1 transition-all duration-200"
    >
      <div className="relative aspect-[4/3] bg-[#F8FAFC] overflow-hidden border-b border-slate-100">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={product.images[0]?.altText ?? product.name}
            loading="lazy"
            className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300 ease-out"
          />
        ) : (
          <div className="h-full w-full flex items-center justify-center text-slate-300">
            <ShoppingBag className="h-11 w-11" />
          </div>
        )}

        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          {!inStock && <Badge tone="danger">Out of stock</Badge>}
          {lowStock && <Badge tone="warning">Only {product.totalAvailableQty} left</Badge>}
          {inStock && hasDiscount && discountPct >= 5 && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#5B45F5] text-white shadow-xs ms-num">
              {discountPct}% OFF
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 text-[12.5px] text-[#64748B] mb-1.5">
          <span className="font-medium truncate">{product.category.name}</span>
          {product.reviewCount > 0 && (
            <span className="inline-flex items-center gap-1 text-[#101828] font-semibold ms-num shrink-0">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              {product.avgRating.toFixed(1)}
              <span className="text-[#64748B] font-normal">({product.reviewCount})</span>
            </span>
          )}
        </div>

        <h3 className="font-heading text-[16px] font-semibold text-[#101828] line-clamp-2 leading-snug group-hover:text-[#5B45F5] transition-colors">
          {product.name}
        </h3>

        <p className="mt-1.5 inline-flex items-center gap-1.5 text-[13px] text-[#64748B] truncate">
          <Store className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span className="truncate">{product.seller.storeName}</span>
        </p>

        <div className="mt-auto pt-4 flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2 ms-num">
            <span className="font-heading text-[19px] font-bold text-[#101828]">
              {formatINR(product.minPricePaise)}
            </span>
            {hasDiscount && (
              <span className="text-[13px] text-slate-400 line-through">
                {formatINR(product.compareAtPaise!)}
              </span>
            )}
          </div>
          {inStock && !lowStock && (
            <span className="text-[12px] font-medium text-[#059669]">In stock</span>
          )}
        </div>
      </div>
    </Link>
  );
}
