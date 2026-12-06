"use client";

import React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Trash2, ShoppingBag, ArrowRight, ShieldCheck } from "lucide-react";
import { formatINR } from "@marketsphere/shared";
import { apiRequest, resolveImageUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { getRoleHomePath } from "@/components/ui/PortalShell";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { PageTransition } from "@/components/ui/Motion";
import { useToast } from "@/components/ui/Toast";

interface CartResponse {
  items: {
    id: string;
    variantId: string;
    quantity: number;
    availableQty: number;
    isPurchasable: boolean;
    sku: string;
    variantTitle: string;
    unitPricePaise: number;
    productName: string;
    productSlug: string;
    seller: { id: string; storeName: string; slug: string };
    imageUrl: string | null;
  }[];
  pricing: {
    subtotalPaise: number;
    discountPaise: number;
    shippingPaise: number;
    totalPaise: number;
  };
}

export default function CartPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const isNonCustomer = !!user && user.role !== "CUSTOMER";

  const { data, isLoading } = useQuery({
    queryKey: ["cart"],
    queryFn: () => apiRequest<CartResponse>("/cart"),
    enabled: !isNonCustomer,
  });

  const updateQtyMutation = useMutation({
    mutationFn: ({ itemId, quantity }: { itemId: string; quantity: number }) =>
      apiRequest(`/cart/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["cart"] }),
    onError: (err) =>
      toast(err instanceof Error ? err.message : "Failed to update quantity.", "error"),
  });

  const removeMutation = useMutation({
    mutationFn: (itemId: string) =>
      apiRequest(`/cart/items/${itemId}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["cart"] });
      toast("Item removed from cart.", "info");
    },
  });

  if (isNonCustomer && user) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <div className="ms-card p-8 space-y-4">
          <h1 className="font-heading text-xl font-bold text-[#101828]">
            Customer Cart Unavailable
          </h1>
          <p className="text-[15px] text-[#64748B]">
            Shopping cart and checkout are available for customer accounts only.
          </p>
          <Link href={getRoleHomePath(user.role)} className="inline-block pt-1">
            <Button>Return to Your Workspace</Button>
          </Link>
        </div>
      </div>
    );
  }

  const items = data?.items ?? [];

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <Skeleton className="h-9 w-56" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-4">
            <Skeleton className="h-32 w-full rounded-[16px]" />
            <Skeleton className="h-32 w-full rounded-[16px]" />
          </div>
          <Skeleton className="h-64 w-full rounded-[16px]" />
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          icon={ShoppingBag}
          title="Your cart is empty"
          description="Explore curated products from verified sellers across MarketSphere."
          action={
            <Link href="/products">
              <Button size="lg">Browse Products</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PageHeader
        title={`Shopping Cart (${items.length})`}
        subtitle="Review your selected items and quantities before checkout"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-4">
          {items.map((item) => {
            const img = resolveImageUrl(item.imageUrl);
            const lineTotal = item.unitPricePaise * item.quantity;
            return (
              <div
                key={item.id}
                className="ms-card p-4 sm:p-5 flex flex-col sm:flex-row gap-4 sm:items-center"
              >
                <div className="h-24 w-24 rounded-[12px] bg-[#F8FAFC] border border-[#E2E8F0] overflow-hidden shrink-0">
                  {img ? (
                    <img
                      src={img}
                      alt={item.productName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center text-slate-300">
                      <ShoppingBag className="h-7 w-7" />
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <Link
                    href={`/products/${item.productSlug}`}
                    className="font-heading text-[16.5px] font-semibold text-[#101828] hover:text-[#5B45F5] transition-colors line-clamp-1"
                  >
                    {item.productName}
                  </Link>
                  <p className="text-[13.5px] text-[#64748B]">
                    {item.variantTitle} · Sold by{" "}
                    <span className="font-medium text-[#344054]">{item.seller.storeName}</span>
                  </p>
                  <p className="text-[14px] text-[#64748B] ms-num">
                    Unit price: {formatINR(item.unitPricePaise)}
                  </p>
                  {!item.isPurchasable && (
                    <p className="text-[13px] font-medium text-[#DC2626] pt-0.5">
                      This item is currently unavailable.
                    </p>
                  )}
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3 shrink-0">
                  <div className="font-heading text-[18px] font-bold text-[#101828] ms-num">
                    {formatINR(lineTotal)}
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="inline-flex items-center rounded-[10px] border border-[#E2E8F0] bg-white">
                      <button
                        type="button"
                        disabled={updateQtyMutation.isPending || item.quantity <= 1}
                        onClick={() =>
                          updateQtyMutation.mutate({ itemId: item.id, quantity: item.quantity - 1 })
                        }
                        className="px-2.5 py-1.5 text-[#344054] hover:bg-slate-100 rounded-l-[10px] disabled:opacity-40 cursor-pointer"
                      >
                        -
                      </button>
                      <motion.span
                        key={item.quantity}
                        initial={{ scale: 0.85 }}
                        animate={{ scale: 1 }}
                        className="px-3 py-1.5 text-[14px] font-semibold text-[#101828] ms-num"
                      >
                        {item.quantity}
                      </motion.span>
                      <button
                        type="button"
                        disabled={updateQtyMutation.isPending || item.quantity >= item.availableQty}
                        onClick={() =>
                          updateQtyMutation.mutate({ itemId: item.id, quantity: item.quantity + 1 })
                        }
                        className="px-2.5 py-1.5 text-[#344054] hover:bg-slate-100 rounded-r-[10px] disabled:opacity-40 cursor-pointer"
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeMutation.mutate(item.id)}
                      className="p-2 rounded-[10px] text-[#64748B] hover:text-[#DC2626] hover:bg-rose-50 transition-colors cursor-pointer"
                      title="Remove item"
                      aria-label={`Remove ${item.productName}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="lg:col-span-4 lg:sticky lg:top-24 ms-glass-card rounded-[20px] p-6 space-y-5">
          <h2 className="font-heading text-[20px] font-bold text-[#101828]">Order Summary</h2>
          <div className="space-y-3 text-[15px] ms-num">
            <div className="flex justify-between text-[#64748B]">
              <span>Subtotal</span>
              <span className="font-medium text-[#101828]">
                {formatINR(data!.pricing.subtotalPaise)}
              </span>
            </div>
            {data!.pricing.discountPaise > 0 && (
              <div className="flex justify-between text-[#059669]">
                <span>Discount</span>
                <span className="font-medium">-{formatINR(data!.pricing.discountPaise)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#64748B]">
              <span>Estimated Shipping</span>
              <span className="font-medium text-[#101828]">
                {data!.pricing.shippingPaise === 0
                  ? "Free"
                  : formatINR(data!.pricing.shippingPaise)}
              </span>
            </div>
            <div className="pt-3.5 border-t border-[#E2E8F0] flex justify-between items-baseline">
              <span className="font-heading font-bold text-[16px] text-[#101828]">Total</span>
              <span className="font-heading font-extrabold text-[22px] text-[#101828]">
                {formatINR(data!.pricing.totalPaise)}
              </span>
            </div>
          </div>

          <Link href="/checkout" className="block">
            <Button size="lg" className="w-full">
              Proceed to Checkout
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>

          <p className="flex items-center justify-center gap-1.5 text-[12.5px] text-[#64748B]">
            <ShieldCheck className="h-4 w-4 text-[#059669]" />
            Inventory reserved safely at checkout
          </p>
        </div>
      </div>
    </PageTransition>
  );
}
