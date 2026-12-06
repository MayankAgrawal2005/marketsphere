"use client";

import React, { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Truck, RotateCcw, Star, CreditCard, MapPin, Store, Package } from "lucide-react";
import { formatINR, formatISTDateTime } from "@marketsphere/shared";
import { apiRequest, resolveImageUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { PortalShell, ACCOUNT_NAV } from "@/components/ui/PortalShell";
import { Badge, humanizeStatus } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { Timeline } from "@/components/ui/Timeline";
import { PageTransition } from "@/components/ui/Motion";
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
  refunds?: { id: string; amountPaise: number; status: string; createdAt?: string }[];
  returnRequests?: { id: string; status: string; reason: string; createdAt: string }[];
  statusHistory?: { id: string; toStatus?: string; status?: string; note?: string | null; createdAt: string }[];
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
      variant?: {
        product?: {
          images?: { publicUrl: string; altText?: string | null }[];
        };
      };
    }[];
    shipments: {
      id: string;
      trackingNumber: string;
      carrier: string;
      providerMode?: string;
      status: string;
      statusHistory: { id: string; status: string; note?: string | null; createdAt: string }[];
    }[];
  }[];
}

function mapCustomerOrderTimelineEntry(status?: string | null): { label: string; description: string } {
  const normalized = (status ?? "").trim().toUpperCase();
  switch (normalized) {
    case "PENDING_PAYMENT":
      return { label: "Order Placed", description: "Your order has been successfully placed." };
    case "CONFIRMED":
      return { label: "Payment Confirmed", description: "Your payment has been successfully verified." };
    case "PROCESSING":
      return { label: "Processing", description: "Your order is being prepared." };
    case "PACKED":
      return { label: "Packed", description: "Your order is packed and ready for dispatch." };
    case "PARTIALLY_SHIPPED":
      return { label: "Partially Shipped", description: "Part of your order has been dispatched." };
    case "SHIPPED":
      return { label: "Shipped", description: "Your order has been dispatched." };
    case "IN_TRANSIT":
      return { label: "In Transit", description: "Your shipment is on the way." };
    case "OUT_FOR_DELIVERY":
      return { label: "Out for Delivery", description: "Your package is out for delivery." };
    case "PARTIALLY_DELIVERED":
      return { label: "Partially Delivered", description: "Part of your order has been delivered." };
    case "DELIVERED":
      return { label: "Delivered", description: "Your order has been successfully delivered." };
    case "CANCELLED":
      return { label: "Cancelled", description: "This order has been cancelled." };
    case "RETURN_REQUESTED":
      return { label: "Return Requested", description: "Your return request has been submitted." };
    case "REFUND_PROCESSING":
      return { label: "Refund Processing", description: "Your refund is being processed." };
    case "REFUNDED":
      return { label: "Refunded", description: "Your refund has been completed." };
    default:
      return {
        label: normalized ? humanizeStatus(normalized) : "Order Update",
        description: "Your order status was updated.",
      };
  }
}

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [reviewItem, setReviewItem] = useState<{ id: string; name: string } | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");

  const [returnItem, setReturnItem] = useState<{
    id: string;
    name: string;
    maxQty: number;
  } | null>(null);
  const [returnQty, setReturnQty] = useState(1);
  const [returnReason, setReturnReason] = useState("");

  const [simSession, setSimSession] = useState<{ providerSessionId: string } | null>(null);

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
    onError: (err) =>
      toast(err instanceof Error ? err.message : "Could not cancel order.", "error"),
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
    onError: (err) =>
      toast(err instanceof Error ? err.message : "Could not submit review.", "error"),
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
    onError: (err) =>
      toast(err instanceof Error ? err.message : "Could not request return.", "error"),
  });

  const retryPaymentMutation = useMutation({
    mutationFn: () =>
      apiRequest<{
        session: {
          provider: string;
          providerSessionId: string;
          checkoutUrl: string | null;
          razorpayKeyId?: string;
        };
      }>("/payments/sessions", {
        method: "POST",
        body: JSON.stringify({ orderId: id }),
      }),
    onSuccess: async ({ session }) => {
      if (session.checkoutUrl) {
        window.location.href = session.checkoutUrl;
        return;
      }
      if (session.provider === "razorpay_test" && session.razorpayKeyId && order) {
        const loaded = await new Promise<boolean>((resolve) => {
          if ((window as unknown as { Razorpay?: unknown }).Razorpay) return resolve(true);
          const s = document.createElement("script");
          s.src = "https://checkout.razorpay.com/v1/checkout.js";
          s.onload = () => resolve(true);
          s.onerror = () => resolve(false);
          document.body.appendChild(s);
        });
        if (!loaded) {
          toast("Could not load Razorpay Checkout.", "error");
          return;
        }
        const RazorpayCtor = (
          window as unknown as {
            Razorpay: new (opts: Record<string, unknown>) => { open: () => void };
          }
        ).Razorpay;
        new RazorpayCtor({
          key: session.razorpayKeyId,
          amount: order.totalPaise,
          currency: "INR",
          name: "MarketSphere",
          description: `Test Order ${order.orderNumber}`,
          order_id: session.providerSessionId,
          prefill: { name: user?.fullName ?? "", email: user?.email ?? "" },
          handler: async (resp: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            await apiRequest("/payments/razorpay/verify", {
              method: "POST",
              body: JSON.stringify({
                orderId: order.id,
                razorpayOrderId: resp.razorpay_order_id,
                razorpayPaymentId: resp.razorpay_payment_id,
                razorpaySignature: resp.razorpay_signature,
              }),
            });
            void queryClient.invalidateQueries({ queryKey: ["order", id] });
            toast("Payment verified! Order confirmed.", "success");
          },
        }).open();
        return;
      }
      setSimSession({ providerSessionId: session.providerSessionId });
    },
    onError: (err) =>
      toast(err instanceof Error ? err.message : "Could not start payment.", "error"),
  });

  const completeSimMutation = useMutation({
    mutationFn: (outcome: "SUCCEEDED" | "FAILED") =>
      apiRequest("/payments/simulator/complete", {
        method: "POST",
        body: JSON.stringify({
          orderId: id,
          providerSessionId: simSession!.providerSessionId,
          outcome,
        }),
      }),
    onSuccess: (_, outcome) => {
      setSimSession(null);
      void queryClient.invalidateQueries({ queryKey: ["order", id] });
      toast(
        outcome === "SUCCEEDED" ? "Payment successful!" : "Payment marked failed.",
        outcome === "SUCCEEDED" ? "success" : "info"
      );
    },
  });

  const order = data?.order;
  const isPaid =
    order?.paymentStatus === "SUCCEEDED" ||
    order?.paymentStatus === "PARTIALLY_REFUNDED" ||
    order?.paymentStatus === "REFUNDED";
  const canPayNow =
    order &&
    order.status === "PENDING_PAYMENT" &&
    (order.paymentStatus === "PENDING" ||
      order.paymentStatus === "FAILED" ||
      order.paymentStatus === "REQUIRES_ACTION");
  const refundedPaise = (order?.refunds ?? [])
    .filter((r) => r.status === "SUCCEEDED")
    .reduce((sum, r) => sum + r.amountPaise, 0);
  const netPaidPaise = order ? Math.max(0, order.totalPaise - refundedPaise) : 0;

  return (
    <PortalShell
      title="Order Details"
      subtitle={order ? `Order ${order.orderNumber}` : "Review items, payment, and tracking"}
      navItems={ACCOUNT_NAV}
    >
      {isLoading || !order ? (
        <div className="space-y-4">
          <Skeleton className="h-24 w-full rounded-[16px]" />
          <Skeleton className="h-44 w-full rounded-[16px]" />
        </div>
      ) : (
        <PageTransition className="space-y-6">
          <div className="ms-card p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-heading text-2xl font-bold text-[#101828] ms-num">
                {order.orderNumber}
              </h2>
              <p className="text-[13.5px] text-[#64748B] mt-0.5 ms-num">
                Placed on {formatISTDateTime(order.createdAt)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge status={order.paymentStatus}>{order.paymentStatus}</Badge>
              <Badge status={order.status}>{order.status}</Badge>
              {canPayNow && (
                <Button
                  size="sm"
                  loading={retryPaymentMutation.isPending}
                  onClick={() => retryPaymentMutation.mutate()}
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  {order.paymentStatus === "FAILED" ? "Retry Payment" : "Pay Now"}
                </Button>
              )}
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="ms-card p-5 space-y-2">
              <h3 className="font-heading text-[16px] font-bold text-[#101828] flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#5B45F5]" />
                Delivery Address
              </h3>
              <p className="font-semibold text-[15px] text-[#101828]">
                {order.shippingAddressSnapshot.fullName}
              </p>
              <p className="text-[14px] text-[#344054]">{order.shippingAddressSnapshot.line1}</p>
              <p className="text-[14px] text-[#344054]">
                {order.shippingAddressSnapshot.city}, {order.shippingAddressSnapshot.state} -{" "}
                {order.shippingAddressSnapshot.postalCode}
              </p>
              <p className="text-[13.5px] text-[#64748B] ms-num">
                Phone: {order.shippingAddressSnapshot.phone}
              </p>
            </div>

            <div className="ms-card p-5 space-y-2.5 text-[14.5px] ms-num">
              <div className="flex items-center justify-between mb-1">
                <h3 className="font-heading text-[16px] font-bold text-[#101828]">
                  Payment Breakdown
                </h3>
                <Badge status={order.paymentStatus}>{order.paymentStatus}</Badge>
              </div>
              <div className="flex justify-between text-[#64748B]">
                <span>Subtotal</span>
                <span className="font-medium text-[#101828]">{formatINR(order.subtotalPaise)}</span>
              </div>
              {order.discountPaise > 0 && (
                <div className="flex justify-between text-[#059669]">
                  <span>Discount</span>
                  <span className="font-medium">-{formatINR(order.discountPaise)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#64748B]">
                <span>Shipping</span>
                <span className="font-medium text-[#101828]">
                  {order.shippingPaise === 0 ? "Free" : formatINR(order.shippingPaise)}
                </span>
              </div>
              <div className="flex justify-between font-bold text-[#101828] pt-2.5 border-t border-[#E2E8F0]">
                <span>{isPaid ? "Total Paid" : "Total Payable"}</span>
                <span className="text-[17px]">{formatINR(order.totalPaise)}</span>
              </div>
              {isPaid && refundedPaise > 0 && (
                <>
                  <div className="flex justify-between text-[#D97706]">
                    <span>Refunded Amount</span>
                    <span className="font-semibold">-{formatINR(refundedPaise)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-[#101828]">
                    <span>Remaining Net Paid</span>
                    <span>{formatINR(netPaidPaise)}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {order.statusHistory && order.statusHistory.length > 0 && (
            <div className="ms-card p-6 space-y-4">
              <h3 className="font-heading text-[17px] font-bold text-[#101828]">Order Timeline</h3>
              <Timeline
                steps={[
                  ...order.statusHistory.map((h, i) => {
                    const eventStatus = (h.toStatus ?? h.status ?? "").trim().toUpperCase();
                    const mapped = mapCustomerOrderTimelineEntry(eventStatus);
                    const isFinalDelivered =
                      eventStatus === "DELIVERED" ||
                      (order.status === "DELIVERED" && i === order.statusHistory!.length - 1);
                    return {
                      label: mapped.label,
                      description: mapped.description,
                      date: formatISTDateTime(h.createdAt),
                      state:
                        eventStatus === "CANCELLED"
                          ? ("danger" as const)
                          : isFinalDelivered || i < order.statusHistory!.length - 1
                          ? ("done" as const)
                          : ("current" as const),
                    };
                  }),
                  ...(order.returnRequests ?? []).map((rr) => ({
                    label:
                      rr.status === "APPROVED"
                        ? "Return approved"
                        : rr.status === "REJECTED"
                        ? "Return rejected"
                        : "Return requested",
                    description: rr.reason,
                    date: formatISTDateTime(rr.createdAt),
                    state:
                      rr.status === "REJECTED"
                        ? ("danger" as const)
                        : ("done" as const),
                  })),
                  ...(order.refunds ?? []).map((rf) => ({
                    label: rf.status === "SUCCEEDED" ? "Refunded" : "Refund processing",
                    description: `${formatINR(rf.amountPaise)}`,
                    date: rf.createdAt ? formatISTDateTime(rf.createdAt) : undefined,
                    state: rf.status === "SUCCEEDED" ? ("done" as const) : ("current" as const),
                  })),
                ]}
              />
            </div>
          )}

          {order.sellerGroups.map((group) => (
            <div key={group.id} className="ms-card p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                <h3 className="font-heading text-[17px] font-bold text-[#101828] flex items-center gap-2">
                  <Store className="h-4 w-4 text-[#5B45F5]" />
                  Sold by {group.seller.storeName}
                </h3>
                <Badge status={group.status}>{group.status}</Badge>
              </div>

              <div className="divide-y divide-[#E2E8F0]">
                {group.items.map((item) => {
                  const thumbUrl = resolveImageUrl(item.variant?.product?.images?.[0]?.publicUrl);
                  return (
                    <div
                      key={item.id}
                      className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="h-14 w-14 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] overflow-hidden shrink-0 flex items-center justify-center">
                          {thumbUrl ? (
                            <img
                              src={thumbUrl}
                              alt={
                                item.variant?.product?.images?.[0]?.altText ??
                                item.productNameSnapshot
                              }
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Package className="h-5 w-5 text-slate-300" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-[15px] text-[#101828] truncate">
                            {item.productNameSnapshot}
                          </p>
                          <p className="text-[13.5px] text-[#64748B] ms-num">
                            {item.variantTitleSnapshot} · Qty {item.quantity} ·{" "}
                            {formatINR(item.unitPricePaise)} each
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-heading font-bold text-[15.5px] text-[#101828] mr-2 ms-num">
                          {formatINR(item.lineTotalPaise)}
                        </span>
                        {item.deliveredQuantity > 0 && (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setReviewItem({ id: item.id, name: item.productNameSnapshot })
                              }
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
                  );
                })}
              </div>

              {group.shipments.length > 0 && (
                <div className="pt-4 border-t border-[#E2E8F0] space-y-3">
                  <h4 className="text-[12.5px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
                    <Truck className="h-4 w-4 text-[#5B45F5]" /> Shipment Tracking
                  </h4>
                  {group.shipments.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-[12px] bg-[#F8FAFC] border border-[#E2E8F0] p-4 text-[13.5px] space-y-2"
                    >
                      <div className="flex flex-wrap justify-between items-center gap-2 font-semibold text-[#101828]">
                        <span className="ms-num">
                          {s.carrier} · {s.trackingNumber}
                          {s.providerMode && s.providerMode !== "easypost" && (
                            <span className="ml-2 text-[11.5px] font-medium text-[#64748B]">
                              (Sandbox test shipment)
                            </span>
                          )}
                        </span>
                        <Badge status={s.status}>{s.status}</Badge>
                      </div>
                      <div className="space-y-1 text-[#64748B]">
                        {s.statusHistory.map((h) => (
                          <p key={h.id} className="ms-num">
                            {formatISTDateTime(h.createdAt)} —{" "}
                            <strong className="text-[#344054]">
                              {humanizeStatus(h.status)}
                            </strong>
                          </p>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </PageTransition>
      )}

      <Dialog
        open={!!simSession}
        onClose={() => setSimSession(null)}
        title="Sandbox Payment Simulator"
      >
        <div className="space-y-3">
          <p className="text-[14.5px] text-[#64748B]">
            Complete test payment for {order?.orderNumber}.
          </p>
          <Button
            className="w-full"
            loading={completeSimMutation.isPending}
            onClick={() => completeSimMutation.mutate("SUCCEEDED")}
          >
            Simulate Successful Payment
          </Button>
          <Button
            variant="outline"
            className="w-full"
            loading={completeSimMutation.isPending}
            onClick={() => completeSimMutation.mutate("FAILED")}
          >
            Simulate Payment Failure
          </Button>
        </div>
      </Dialog>

      <Dialog open={!!reviewItem} onClose={() => setReviewItem(null)} title="Write Verified Review">
        <div className="space-y-4">
          <p className="text-[14.5px] font-medium text-[#344054]">{reviewItem?.name}</p>
          <div>
            <label className="block text-[14px] font-medium text-[#344054] mb-1.5">Rating</label>
            <select
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="w-full h-11 rounded-[10px] border border-[#E2E8F0] px-3.5 text-[15px]"
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} Stars
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#344054] mb-1.5">Review</label>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="w-full rounded-[10px] border border-[#E2E8F0] p-3.5 text-[15px]"
              placeholder="Share your experience with this product..."
            />
          </div>
          <Button
            className="w-full"
            size="lg"
            loading={reviewMutation.isPending}
            onClick={() => reviewMutation.mutate()}
          >
            Submit Review
          </Button>
        </div>
      </Dialog>

      <Dialog open={!!returnItem} onClose={() => setReturnItem(null)} title="Request Return">
        <div className="space-y-4">
          <p className="text-[14.5px] font-medium text-[#344054]">{returnItem?.name}</p>
          <div>
            <label className="block text-[14px] font-medium text-[#344054] mb-1.5">
              Quantity (max {returnItem?.maxQty})
            </label>
            <input
              type="number"
              min={1}
              max={returnItem?.maxQty ?? 1}
              value={returnQty}
              onChange={(e) => setReturnQty(Number(e.target.value))}
              className="w-full h-11 rounded-[10px] border border-[#E2E8F0] px-3.5 text-[15px] ms-num"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#344054] mb-1.5">
              Reason for return
            </label>
            <textarea
              rows={3}
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              className="w-full rounded-[10px] border border-[#E2E8F0] p-3.5 text-[15px]"
              placeholder="Describe the issue..."
            />
          </div>
          <Button
            className="w-full"
            size="lg"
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
