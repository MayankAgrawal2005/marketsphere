"use client";

import React, { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Truck, RotateCcw, Star } from "lucide-react";
import { formatINR, formatISTDateTime } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, ACCOUNT_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";

interface OrderDetail {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  subtotalPaise: number;
  discountPaise: number;
  shippingPaise: number;
  totalPaise: number;
  createdAt: string;
  shippingAddressSnapshot: {
    fullName: string;
    phone: string;
    line1: string;
    city: string;
    state: string;
    postalCode: string;
  };
  sellerGroups: {
    id: string;
    status: string;
    seller: { storeName: string };
    items: {
      id: string;
      productNameSnapshot: string;
      variantTitleSnapshot: string;
      quantity: number;
      deliveredQuantity: number;
      returnedQuantity: number;
      unitPricePaise: number;
      lineTotalPaise: number;
    }[];
    shipments: {
      id: string;
      trackingNumber: string;
      carrier: string;
      status: string;
      statusHistory: { id: string; status: string; note?: string | null; createdAt: string }[];
    }[];
  }[];
}

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [reviewItem, setReviewItem] = useState<{ id: string; name: string } | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");

  const [returnItem, setReturnItem] = useState<{ id: string; name: string; maxQty: number } | null>(null);
  const [returnQty, setReturnQty] = useState(1);
  const [returnReason, setReturnReason] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["order", id],
    queryFn: () => apiRequest<{ order: OrderDetail }>(`/orders/${id}`),
  });

  const cancelMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/orders/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Cancelled by customer" }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["order", id] });
      toast("Order cancelled.", "info");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not cancel order.", "error"),
  });

  const reviewMutation = useMutation({
    mutationFn: () =>
      apiRequest("/reviews", {
        method: "POST",
        body: JSON.stringify({ orderItemId: reviewItem!.id, rating, comment }),
      }),
    onSuccess: () => {
      setReviewItem(null);
      setComment("");
      toast("Thank you! Your verified review has been published.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not submit review.", "error"),
  });

  const returnMutation = useMutation({
    mutationFn: () =>
      apiRequest("/returns", {
        method: "POST",
        body: JSON.stringify({
          orderId: id,
          reason: returnReason,
          items: [{ orderItemId: returnItem!.id, quantity: returnQty }],
        }),
      }),
    onSuccess: () => {
      setReturnItem(null);
      setReturnReason("");
      void queryClient.invalidateQueries({ queryKey: ["order", id] });
      toast("Return request submitted.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not request return.", "error"),
  });

  const order = data?.order;

  return (
    <PortalShell title="Order Details" navItems={ACCOUNT_NAV}>
      {isLoading || !order ? (
        <p className="text-sm text-slate-500">Loading order details...</p>
      ) : (
        <div className="space-y-6">
          <div className="rounded-2xl bg-white p-6 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">{order.orderNumber}</h2>
              <p className="text-xs text-slate-500">Placed on {formatISTDateTime(order.createdAt)}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge status={order.paymentStatus}>{order.paymentStatus}</Badge>
              <Badge status={order.status}>{order.status.replaceAll("_", " ")}</Badge>
              {(order.status === "PENDING_PAYMENT" || order.status === "CONFIRMED") && (
                <Button
                  variant="outline"
                  size="sm"
                  loading={cancelMutation.isPending}
                  onClick={() => cancelMutation.mutate()}
                >
                  Cancel Order
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-white p-5 border border-slate-200 text-sm space-y-1">
              <h3 className="font-bold text-slate-900 mb-2">Delivery Address</h3>
              <p className="font-medium">{order.shippingAddressSnapshot.fullName}</p>
              <p className="text-slate-600">{order.shippingAddressSnapshot.line1}</p>
              <p className="text-slate-600">
                {order.shippingAddressSnapshot.city}, {order.shippingAddressSnapshot.state} -{" "}
                {order.shippingAddressSnapshot.postalCode}
              </p>
              <p className="text-slate-500">Phone: {order.shippingAddressSnapshot.phone}</p>
            </div>

            <div className="rounded-2xl bg-white p-5 border border-slate-200 text-sm space-y-1.5">
              <h3 className="font-bold text-slate-900 mb-2">Payment Breakdown</h3>
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>{formatINR(order.subtotalPaise)}</span>
              </div>
              {order.discountPaise > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span>-{formatINR(order.discountPaise)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Shipping</span>
                <span>{order.shippingPaise === 0 ? "Free" : formatINR(order.shippingPaise)}</span>
              </div>
              <div className="flex justify-between font-bold text-slate-900 pt-2 border-t border-slate-100">
                <span>Total Paid</span>
                <span>{formatINR(order.totalPaise)}</span>
              </div>
            </div>
          </div>

          {order.sellerGroups.map((group) => (
            <div key={group.id} className="rounded-2xl bg-white p-6 border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900">Sold by {group.seller.storeName}</h3>
                <Badge status={group.status}>{group.status.replaceAll("_", " ")}</Badge>
              </div>

              <div className="divide-y divide-slate-100">
                {group.items.map((item) => (
                  <div key={item.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div>
                      <p className="font-medium text-slate-900">{item.productNameSnapshot}</p>
                      <p className="text-xs text-slate-500">
                        {item.variantTitleSnapshot} · Qty {item.quantity} · {formatINR(item.unitPricePaise)} each
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 mr-2">
                        {formatINR(item.lineTotalPaise)}
                      </span>
                      {item.deliveredQuantity > 0 && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setReviewItem({ id: item.id, name: item.productNameSnapshot })}
                          >
                            <Star className="h-3.5 w-3.5" /> Review
                          </Button>
                          {item.deliveredQuantity - item.returnedQuantity > 0 && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setReturnQty(1);
                                setReturnItem({
                                  id: item.id,
                                  name: item.productNameSnapshot,
                                  maxQty: item.deliveredQuantity - item.returnedQuantity,
                                });
                              }}
                            >
                              <RotateCcw className="h-3.5 w-3.5" /> Return
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {group.shipments.length > 0 && (
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Truck className="h-3.5 w-3.5" /> Shipment Tracking
                  </h4>
                  {group.shipments.map((s) => (
                    <div key={s.id} className="rounded-xl bg-slate-50 p-3 text-xs space-y-1.5">
                      <div className="flex justify-between font-medium text-slate-800">
                        <span>
                          {s.carrier} · {s.trackingNumber}
                        </span>
                        <Badge status={s.status}>{s.status}</Badge>
                      </div>
                      <div className="space-y-1 text-slate-600">
                        {s.statusHistory.map((h) => (
                          <p key={h.id}>
                            {formatISTDateTime(h.createdAt)} — <strong>{h.status}</strong>
                            {h.note ? `: ${h.note}` : ""}
                          </p>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!reviewItem} onClose={() => setReviewItem(null)} title="Write Verified Review">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">{reviewItem?.name}</p>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Rating</label>
            <select
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} Stars
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Review</label>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-3 text-sm"
              placeholder="Share your experience with this product..."
            />
          </div>
          <Button
            className="w-full"
            loading={reviewMutation.isPending}
            onClick={() => reviewMutation.mutate()}
          >
            Submit Review
          </Button>
        </div>
      </Dialog>

      <Dialog open={!!returnItem} onClose={() => setReturnItem(null)} title="Request Return">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">{returnItem?.name}</p>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Quantity (max {returnItem?.maxQty})
            </label>
            <input
              type="number"
              min={1}
              max={returnItem?.maxQty ?? 1}
              value={returnQty}
              onChange={(e) => setReturnQty(Number(e.target.value))}
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Reason for return</label>
            <textarea
              rows={3}
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-3 text-sm"
              placeholder="Describe the issue..."
            />
          </div>
          <Button
            className="w-full"
            loading={returnMutation.isPending}
            onClick={() => returnMutation.mutate()}
          >
            Submit Return Request
          </Button>
        </div>
      </Dialog>
    </PortalShell>
  );
}
