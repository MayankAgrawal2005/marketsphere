"use client";

import React from "react";
import Link from "next/link";
import { Star, ShoppingBag } from "lucide-react";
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

  return (
    <Link
      href={`/products/${product.slug}`}
      className="group flex flex-col rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs hover:shadow-md hover:border-indigo-200 transition-all"
    >
      <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={product.images[0]?.altText ?? product.name}
            className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div className="h-full w-full flex items-center justify-center text-slate-400">
            <ShoppingBag className="h-10 w-10" />
          </div>
        )}
        {!inStock && (
          <div className="absolute top-2.5 left-2.5">
            <Badge tone="danger">Out of stock</Badge>
          </div>
        )}
        {lowStock && (
          <div className="absolute top-2.5 left-2.5">
            <Badge tone="warning">Only {product.totalAvailableQty} left</Badge>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
          <span>{product.category.name}</span>
          {product.reviewCount > 0 && (
            <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              {product.avgRating.toFixed(1)} ({product.reviewCount})
            </span>
          )}
        </div>

        <h3 className="font-semibold text-slate-900 line-clamp-2 group-hover:text-indigo-600 transition-colors">
          {product.name}
        </h3>
        <p className="mt-1 text-xs text-slate-500">by {product.seller.storeName}</p>

        <div className="mt-auto pt-3 flex items-baseline gap-2">
          <span className="text-base font-bold text-slate-900">
            {formatINR(product.minPricePaise)}
          </span>
          {product.compareAtPaise && product.compareAtPaise > product.minPricePaise && (
            <span className="text-xs text-slate-400 line-through">
              {formatINR(product.compareAtPaise)}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
