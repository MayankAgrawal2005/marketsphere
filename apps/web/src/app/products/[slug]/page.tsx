"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Star, ShoppingCart, Zap, Store, CheckCircle2, ArrowLeft } from "lucide-react";
import { formatINR, formatISTDate } from "@marketsphere/shared";
import { apiRequest, resolveImageUrl } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { ProductCard, type ProductSummary } from "@/components/ui/ProductCard";

interface ProductDetail {
  id: string;
  name: string;
  slug: string;
  description: string;
  avgRating: number;
  reviewCount: number;
  category: { id: string; name: string; slug: string };
  seller: { id: string; storeName: string; slug: string; description?: string | null };
  images: { id: string; publicUrl: string; altText?: string | null }[];
  variants: {
    id: string;
    sku: string;
    title: string;
    size?: string | null;
    color?: string | null;
    pricePaise: number;
    compareAtPaise?: number | null;
    availableQty: number;
  }[];
  reviews: {
    id: string;
    rating: number;
    title?: string | null;
    comment: string;
    createdAt: string;
    customer: { fullName: string };
  }[];
}

export default function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading, isError } = useQuery({
    queryKey: ["product", slug],
    queryFn: () => apiRequest<{ product: ProductDetail }>(`/catalog/products/${slug}`),
  });

  const product = data?.product;

  const { data: similarData } = useQuery({
    queryKey: ["recommendations", "similar", product?.id],
    queryFn: () =>
      apiRequest<{ items: ProductSummary[] }>(
        `/recommendations?productId=${encodeURIComponent(product!.id)}&limit=4`
      ),
    enabled: !!product?.id,
  });
  const [selectedVariantId, setSelectedVariantId] = useState<string>("");
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    if (product?.variants.length && !selectedVariantId) {
      const firstAvailable = product.variants.find((v) => v.availableQty > 0) ?? product.variants[0];
      if (firstAvailable) setSelectedVariantId(firstAvailable.id);
    }
  }, [product, selectedVariantId]);

  const activeVariant =
    product?.variants.find((v) => v.id === selectedVariantId) ?? product?.variants[0];

  const addToCartMutation = useMutation({
    mutationFn: (goToCheckout: boolean) =>
      apiRequest("/cart/items", {
        method: "POST",
        body: JSON.stringify({ variantId: activeVariant!.id, quantity }),
      }).then(() => goToCheckout),
    onSuccess: (goToCheckout) => {
      void queryClient.invalidateQueries({ queryKey: ["cart"] });
      toast("Added to your cart.", "success");
      if (goToCheckout) router.push("/checkout");
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : "Could not add item to cart.", "error");
    },
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 grid grid-cols-1 lg:grid-cols-2 gap-10">
        <Skeleton className="aspect-square w-full rounded-2xl" />
        <div className="space-y-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }

  if (isError || !product) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">Product not found</h1>
        <p className="text-slate-600">This listing may have been removed or is currently unavailable.</p>
        <Link href="/products" className="inline-flex items-center gap-2 text-indigo-600 font-medium">
          <ArrowLeft className="h-4 w-4" /> Back to catalog
        </Link>
      </div>
    );
  }

  const activeImageUrl = resolveImageUrl(product.images[activeImageIdx]?.publicUrl);
  const maxQty = Math.min(20, Math.max(1, activeVariant?.availableQty ?? 0));

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-12">
      <nav className="text-xs text-slate-500 flex items-center gap-2">
        <Link href="/products" className="hover:text-indigo-600">Products</Link>
        <span>/</span>
        <Link href={`/products?category=${product.category.slug}`} className="hover:text-indigo-600">
          {product.category.name}
        </Link>
        <span>/</span>
        <span className="text-slate-800 font-medium">{product.name}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        {/* Image Gallery */}
        <div className="space-y-3">
          <div className="aspect-square rounded-2xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center">
            {activeImageUrl ? (
              <img
                src={activeImageUrl}
                alt={product.images[activeImageIdx]?.altText ?? product.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-sm text-slate-400">No image available</span>
            )}
          </div>
          {product.images.length > 1 && (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {product.images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={`h-18 w-18 rounded-xl overflow-hidden border-2 shrink-0 ${
                    idx === activeImageIdx ? "border-indigo-600" : "border-slate-200"
                  }`}
                >
                  <img
                    src={resolveImageUrl(img.publicUrl) ?? ""}
                    alt={img.altText ?? product.name}
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info */}
        <div className="space-y-6">
          <div>
            <Link
              href={`/sellers/${product.seller.slug}`}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700"
            >
              <Store className="h-4 w-4" />
              {product.seller.storeName}
            </Link>
            <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900">{product.name}</h1>

            <div className="mt-2 flex items-center gap-3">
              {product.reviewCount > 0 && (
                <span className="inline-flex items-center gap-1 text-sm font-medium text-slate-800">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                  {product.avgRating.toFixed(1)} ({product.reviewCount} verified reviews)
                </span>
              )}
              {activeVariant && (
                <Badge tone={activeVariant.availableQty > 0 ? "success" : "danger"}>
                  {activeVariant.availableQty > 0
                    ? `${activeVariant.availableQty} in stock`
                    : "Out of stock"}
                </Badge>
              )}
            </div>
          </div>

          {activeVariant && (
            <div className="flex items-baseline gap-3">
              <span className="text-3xl font-bold text-slate-900">
                {formatINR(activeVariant.pricePaise)}
              </span>
              {activeVariant.compareAtPaise &&
                activeVariant.compareAtPaise > activeVariant.pricePaise && (
                  <span className="text-base text-slate-400 line-through">
                    {formatINR(activeVariant.compareAtPaise)}
                  </span>
                )}
            </div>
          )}

          <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
            {product.description}
          </p>

          {/* Variant Selector */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-900">Select Option</label>
            <div className="flex flex-wrap gap-2">
              {product.variants.map((v) => {
                const selected = v.id === activeVariant?.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setSelectedVariantId(v.id);
                      setQuantity(1);
                    }}
                    className={`px-3.5 py-2 rounded-xl border text-sm font-medium transition-colors cursor-pointer ${
                      selected
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {v.title}
                    {v.availableQty === 0 && " (Out of stock)"}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quantity & Actions */}
          {activeVariant && activeVariant.availableQty > 0 && (
            <div className="space-y-4 pt-2">
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-slate-700">Quantity</span>
                <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="px-3 py-1.5 text-slate-700 hover:bg-slate-100"
                  >
                    -
                  </button>
                  <span className="px-4 py-1.5 text-sm font-semibold">{quantity}</span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                    className="px-3 py-1.5 text-slate-700 hover:bg-slate-100"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <Button
                  size="lg"
                  className="flex-1"
                  loading={addToCartMutation.isPending}
                  onClick={() => addToCartMutation.mutate(false)}
                >
                  <ShoppingCart className="h-4 w-4" />
                  Add to Cart
                </Button>
                <Button
                  size="lg"
                  variant="secondary"
                  className="flex-1"
                  loading={addToCartMutation.isPending}
                  onClick={() => addToCartMutation.mutate(true)}
                >
                  <Zap className="h-4 w-4" />
                  Buy Now
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Verified Customer Reviews */}
      <section className="border-t border-slate-200 pt-10 space-y-5">
        <h2 className="text-xl font-bold text-slate-900">
          Customer Reviews ({product.reviewCount})
        </h2>

        {product.reviews.length === 0 ? (
          <p className="text-sm text-slate-600">No verified reviews yet for this product.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {product.reviews.map((r) => (
              <div key={r.id} className="rounded-2xl bg-white p-5 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`h-4 w-4 ${
                          i < r.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-xs text-slate-500">{formatISTDate(r.createdAt)}</span>
                </div>
                {r.title && <h3 className="font-semibold text-slate-900 text-sm">{r.title}</h3>}
                <p className="text-sm text-slate-600">{r.comment}</p>
                <p className="text-xs text-slate-500 inline-flex items-center gap-1 pt-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Verified purchase by {r.customer.fullName}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* You May Also Like */}
      {(similarData?.items.length ?? 0) > 0 && (
        <section className="border-t border-slate-200 pt-10 space-y-5">
          <h2 className="text-xl font-bold text-slate-900">You May Also Like</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {similarData!.items.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
