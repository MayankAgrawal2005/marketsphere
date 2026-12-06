"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Star,
  ShoppingCart,
  Zap,
  Store,
  CheckCircle2,
  ArrowLeft,
  ShieldCheck,
  Truck,
  ChevronRight,
} from "lucide-react";
import { formatINR, formatISTDate } from "@marketsphere/shared";
import { apiRequest, resolveImageUrl } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { ProductCard, type ProductSummary } from "@/components/ui/ProductCard";
import { PageTransition } from "@/components/ui/Motion";

interface ProductDetail {
  id: string;
  name: string;
  slug: string;
  brand?: string | null;
  description: string;
  specifications?: string | null;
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
      const firstAvailable =
        product.variants.find((v) => v.availableQty > 0) ?? product.variants[0];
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
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 lg:grid-cols-2 gap-10">
        <Skeleton className="aspect-square w-full rounded-[20px]" />
        <div className="space-y-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    );
  }

  if (isError || !product) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center space-y-4">
        <div className="ms-card p-10 space-y-4">
          <h1 className="font-heading text-2xl font-bold text-[#101828]">Product not found</h1>
          <p className="text-[15px] text-[#64748B]">
            This listing may have been removed or is currently unavailable.
          </p>
          <Link
            href="/products"
            className="inline-flex items-center gap-2 text-[#5B45F5] font-semibold hover:text-[#4338CA]"
          >
            <ArrowLeft className="h-4 w-4" /> Back to catalog
          </Link>
        </div>
      </div>
    );
  }

  const activeImageUrl = resolveImageUrl(product.images[activeImageIdx]?.publicUrl);
  const maxQty = Math.min(20, Math.max(1, activeVariant?.availableQty ?? 0));
  const hasDiscount =
    activeVariant?.compareAtPaise && activeVariant.compareAtPaise > activeVariant.pricePaise;
  const discountPct = hasDiscount
    ? Math.round(
        ((activeVariant!.compareAtPaise! - activeVariant!.pricePaise) /
          activeVariant!.compareAtPaise!) *
          100
      )
    : 0;

  return (
    <PageTransition className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-14">
      <nav className="text-[13.5px] text-[#64748B] flex items-center gap-1.5 flex-wrap">
        <Link href="/products" className="hover:text-[#5B45F5] transition-colors">
          Products
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <Link
          href={`/products?category=${product.category.slug}`}
          className="hover:text-[#5B45F5] transition-colors"
        >
          {product.category.name}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <span className="text-[#101828] font-medium truncate">{product.name}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Image Gallery */}
        <div className="lg:col-span-6 space-y-3.5">
          <div className="group aspect-square rounded-[20px] bg-white border border-[#E2E8F0] shadow-[0_4px_14px_-4px_rgba(16,24,40,0.06)] overflow-hidden flex items-center justify-center">
            {activeImageUrl ? (
              <img
                src={activeImageUrl}
                alt={product.images[activeImageIdx]?.altText ?? product.name}
                className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
              />
            ) : (
              <span className="text-sm text-[#64748B]">No image available</span>
            )}
          </div>
          {product.images.length > 1 && (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {product.images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={`h-20 w-20 rounded-[12px] overflow-hidden border-2 shrink-0 transition-all cursor-pointer ${
                    idx === activeImageIdx
                      ? "border-[#5B45F5] ring-2 ring-[#5B45F5]/20"
                      : "border-[#E2E8F0] hover:border-slate-300"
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
        <div className="lg:col-span-6 ms-card-premium p-6 sm:p-8 space-y-6">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link
                href={`/sellers/${product.seller.slug}`}
                className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#5B45F5] hover:text-[#4338CA]"
              >
                <Store className="h-4 w-4" />
                {product.seller.storeName}
              </Link>
              {product.brand && (
                <span className="text-[13px] font-medium text-[#64748B] bg-slate-100 px-2.5 py-0.5 rounded-full">
                  {product.brand}
                </span>
              )}
            </div>

            <h1 className="font-heading text-[26px] sm:text-[32px] font-bold text-[#101828] leading-tight">
              {product.name}
            </h1>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {product.reviewCount > 0 && (
                <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#101828] ms-num">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                  {product.avgRating.toFixed(1)}
                  <span className="text-[#64748B] font-normal">
                    ({product.reviewCount} verified reviews)
                  </span>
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
            <div className="flex flex-wrap items-baseline gap-3 pb-4 border-b border-[#E2E8F0] ms-num">
              <span className="font-heading text-[32px] font-extrabold text-[#101828]">
                {formatINR(activeVariant.pricePaise)}
              </span>
              {hasDiscount && (
                <>
                  <span className="text-[17px] text-slate-400 line-through">
                    {formatINR(activeVariant.compareAtPaise!)}
                  </span>
                  {discountPct >= 5 && (
                    <span className="rounded-full bg-[#EEF0FF] px-2.5 py-0.5 text-[12.5px] font-bold text-[#4338CA]">
                      Save {discountPct}%
                    </span>
                  )}
                </>
              )}
            </div>
          )}

          <p className="text-[15px] text-[#344054] leading-relaxed whitespace-pre-line">
            {product.description}
          </p>

          {/* Variant Selector */}
          <div className="space-y-2.5">
            <label className="block text-[14px] font-semibold text-[#101828]">
              Select Option
            </label>
            <div className="flex flex-wrap gap-2.5">
              {product.variants.map((v) => {
                const selected = v.id === activeVariant?.id;
                const unavailable = v.availableQty === 0;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={unavailable}
                    onClick={() => {
                      setSelectedVariantId(v.id);
                      setQuantity(1);
                    }}
                    className={`px-4 py-2.5 rounded-[12px] border text-[14px] font-medium transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      selected
                        ? "border-[#5B45F5] bg-[#EEF0FF] text-[#4338CA] ring-2 ring-[#5B45F5]/20 font-semibold"
                        : "border-[#E2E8F0] bg-white text-[#344054] hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {v.title}
                    {unavailable && " (Out of stock)"}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quantity & Actions */}
          {activeVariant && activeVariant.availableQty > 0 && (
            <div className="space-y-4 pt-2">
              <div className="flex items-center gap-4">
                <span className="text-[14px] font-medium text-[#344054]">Quantity</span>
                <div className="inline-flex items-center rounded-[10px] border border-[#E2E8F0] bg-white">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="px-3.5 py-2 text-[#344054] hover:bg-slate-100 rounded-l-[10px] cursor-pointer"
                  >
                    -
                  </button>
                  <span className="px-4 py-2 text-[15px] font-semibold text-[#101828] ms-num">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                    className="px-3.5 py-2 text-[#344054] hover:bg-slate-100 rounded-r-[10px] cursor-pointer"
                  >
                    +
                  </button>
                </div>
                <span className="text-[13px] text-[#64748B] ms-num">
                  SKU: {activeVariant.sku}
                </span>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-[#E2E8F0] text-[13.5px] text-[#64748B]">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-[#5B45F5]" />
              Free shipping on orders above ₹999
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#059669]" />
              7-day verified return policy
            </div>
          </div>
        </div>
      </div>

      {/* Specifications */}
      {product.specifications && (
        <section className="ms-card p-6 sm:p-8 space-y-3">
          <h2 className="font-heading text-[20px] font-bold text-[#101828]">Specifications</h2>
          <p className="text-[15px] text-[#344054] whitespace-pre-line leading-relaxed">
            {product.specifications}
          </p>
        </section>
      )}

      {/* Verified Customer Reviews */}
      <section className="border-t border-[#E2E8F0] pt-10 space-y-5">
        <h2 className="font-heading text-[22px] font-bold text-[#101828]">
          Customer Reviews ({product.reviewCount})
        </h2>

        {product.reviews.length === 0 ? (
          <div className="ms-card p-8 text-center text-[15px] text-[#64748B]">
            No verified reviews yet for this product.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {product.reviews.map((r) => (
              <div key={r.id} className="ms-card p-5 space-y-2.5">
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
                  <span className="text-[12.5px] text-[#64748B] ms-num">
                    {formatISTDate(r.createdAt)}
                  </span>
                </div>
                {r.title && (
                  <h3 className="font-heading font-semibold text-[#101828] text-[15.5px]">
                    {r.title}
                  </h3>
                )}
                <p className="text-[14.5px] text-[#344054] leading-relaxed">{r.comment}</p>
                <p className="text-[12.5px] text-[#64748B] inline-flex items-center gap-1.5 pt-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
                  Verified purchase by {r.customer.fullName}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* You May Also Like */}
      {(similarData?.items.length ?? 0) > 0 && (
        <section className="border-t border-[#E2E8F0] pt-10 space-y-5">
          <h2 className="font-heading text-[22px] font-bold text-[#101828]">You May Also Like</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {similarData!.items.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}
    </PageTransition>
  );
}
