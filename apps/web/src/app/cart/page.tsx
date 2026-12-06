"use client";

import React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, ShoppingBag, ArrowRight } from "lucide-react";
import { formatINR } from "@marketsphere/shared";
import { apiRequest, resolveImageUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { getRoleHomePath } from "@/components/ui/PortalShell";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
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

  if (user && user.role !== "CUSTOMER") {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Customer Cart Unavailable</h1>
        <p className="text-sm text-slate-600">
          Shopping cart and checkout are available for customer accounts only.
        </p>
        <Link href={getRoleHomePath(user.role)}>
          <Button>Return to Your Workspace</Button>
        </Link>
      </div>
    );
  }

  const { data, isLoading } = useQuery({
    queryKey: ["cart"],
    queryFn: () => apiRequest<CartResponse>("/cart"),
  });

  const updateQtyMutation = useMutation({
    mutationFn: ({ itemId, quantity }: { itemId: string; quantity: number }) =>
      apiRequest(`/cart/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["cart"] }),
    onError: (err) => toast(err instanceof Error ? err.message : "Failed to update quantity.", "error"),
  });

  const removeMutation = useMutation({
    mutationFn: (itemId: string) =>
      apiRequest(`/cart/items/${itemId}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["cart"] });
      toast("Item removed from cart.", "info");
    },
  });

  const items = data?.items ?? [];

  if (isLoading) {
    return <div className="mx-auto max-w-5xl px-4 py-10 text-sm text-slate-500">Loading your cart...</div>;
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-14">
        <EmptyState
          icon={ShoppingBag}
          title="Your cart is empty"
          description="Explore curated products from verified sellers across MarketSphere."
          action={
            <Link href="/products">
              <Button>Browse Products</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Shopping Cart ({items.length})</h1>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-4">
          {items.map((item) => {
            const img = resolveImageUrl(item.imageUrl);
            return (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row gap-4 rounded-2xl bg-white p-4 border border-slate-200"
              >
                <div className="h-24 w-24 rounded-xl bg-slate-100 overflow-hidden shrink-0">
                  {img && <img src={img} alt={item.productName} className="h-full w-full object-cover" />}
                </div>
                <div className="flex-1 min-w-0">
                  <Link href={`/products/${item.productSlug}`} className="font-semibold text-slate-900 hover:text-indigo-600">
                    {item.productName}
                  </Link>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {item.variantTitle} · Sold by {item.seller.storeName}
                  </p>
                  <p className="text-sm font-bold text-slate-900 mt-2">
                    {formatINR(item.unitPricePaise)}
                  </p>
                  {!item.isPurchasable && (
                    <p className="text-xs text-rose-600 mt-1">This item is currently unavailable.</p>
                  )}
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2">
                  <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white">
                    <button
                      type="button"
                      onClick={() =>
                        updateQtyMutation.mutate({ itemId: item.id, quantity: item.quantity - 1 })
                      }
                      className="px-2.5 py-1 text-slate-700 hover:bg-slate-100"
                    >
                      -
                    </button>
                    <span className="px-3 py-1 text-sm font-medium">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateQtyMutation.mutate({ itemId: item.id, quantity: item.quantity + 1 })
                      }
                      className="px-2.5 py-1 text-slate-700 hover:bg-slate-100"
                    >
                      +
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeMutation.mutate(item.id)}
                    className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl bg-white p-6 border border-slate-200 h-fit space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Order Summary</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span>{formatINR(data!.pricing.subtotalPaise)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Estimated Shipping</span>
              <span>
                {data!.pricing.shippingPaise === 0 ? "Free" : formatINR(data!.pricing.shippingPaise)}
              </span>
            </div>
            <div className="pt-3 border-t border-slate-200 flex justify-between font-bold text-base text-slate-900">
              <span>Total</span>
              <span>{formatINR(data!.pricing.totalPaise)}</span>
            </div>
          </div>
          <Link href="/checkout" className="block">
            <Button size="lg" className="w-full">
              Proceed to Checkout
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
