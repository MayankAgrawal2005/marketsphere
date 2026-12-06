"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, MapPin, Tag, CreditCard, CheckCircle2 } from "lucide-react";
import { formatINR } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { getRoleHomePath } from "@/components/ui/PortalShell";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageTransition } from "@/components/ui/Motion";
import { useToast } from "@/components/ui/Toast";

interface Address {
  id: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  postalCode: string;
  isDefault: boolean;
}

export default function CheckoutPage() {
  const { user, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState("");
  const [showNewAddress, setShowNewAddress] = useState(false);
  const [newAddr, setNewAddr] = useState({
    fullName: "",
    phone: "",
    line1: "",
    city: "",
    state: "",
    postalCode: "",
  });

  const [pendingOrder, setPendingOrder] = useState<{
    id: string;
    orderNumber: string;
    totalPaise: number;
  } | null>(null);
  const [paymentSession, setPaymentSession] = useState<{
    provider: string;
    providerSessionId: string;
    checkoutUrl: string | null;
    razorpayKeyId?: string;
    amountPaise?: number;
    currency?: string;
    orderNumber?: string;
    isSimulated: boolean;
  } | null>(null);

  const { data: cartData } = useQuery({
    queryKey: ["cart", appliedCoupon],
    queryFn: () =>
      apiRequest<{
        items: {
          id: string;
          productName: string;
          variantTitle: string;
          quantity: number;
          unitPricePaise: number;
        }[];
        pricing: {
          subtotalPaise: number;
          discountPaise: number;
          shippingPaise: number;
          totalPaise: number;
        };
        couponError: string | null;
      }>(`/cart${appliedCoupon ? `?coupon=${encodeURIComponent(appliedCoupon)}` : ""}`),
    enabled: !!user && user.role === "CUSTOMER",
  });

  const { data: addrData, refetch: refetchAddresses } = useQuery({
    queryKey: ["addresses"],
    queryFn: () => apiRequest<{ addresses: Address[] }>("/users/me/addresses"),
    enabled: !!user && user.role === "CUSTOMER",
  });

  useEffect(() => {
    const addrs = addrData?.addresses ?? [];
    if (addrs.length > 0 && !selectedAddressId) {
      const def = addrs.find((a) => a.isDefault) ?? addrs[0];
      if (def) setSelectedAddressId(def.id);
    }
  }, [addrData, selectedAddressId]);

  const addAddressMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ address: Address }>("/users/me/addresses", {
        method: "POST",
        body: JSON.stringify({ ...newAddr, isDefault: true }),
      }),
    onSuccess: async (res) => {
      await refetchAddresses();
      setSelectedAddressId(res.address.id);
      setShowNewAddress(false);
      toast("Delivery address saved.", "success");
    },
    onError: (err) =>
      toast(err instanceof Error ? err.message : "Could not save address.", "error"),
  });

  const placeOrderMutation = useMutation({
    mutationFn: async () => {
      const checkoutRes = await apiRequest<{
        order: { id: string; orderNumber: string; totalPaise: number };
      }>("/checkout", {
        method: "POST",
        body: JSON.stringify({
          addressId: selectedAddressId,
          couponCode: appliedCoupon || undefined,
          idempotencyKey: `chk-${crypto.randomUUID()}`,
        }),
      });

      const sessionRes = await apiRequest<{
        session: {
          provider: string;
          providerSessionId: string;
          checkoutUrl: string | null;
          razorpayKeyId?: string;
          amountPaise?: number;
          currency?: string;
          orderNumber?: string;
          isSimulated: boolean;
        };
      }>("/payments/sessions", {
        method: "POST",
        body: JSON.stringify({ orderId: checkoutRes.order.id }),
      });

      return { order: checkoutRes.order, session: sessionRes.session };
    },
    onSuccess: ({ order, session }) => {
      void queryClient.invalidateQueries({ queryKey: ["cart"] });
      if (session.checkoutUrl) {
        window.location.href = session.checkoutUrl;
        return;
      }
      setPendingOrder(order);
      setPaymentSession(session);
      if (session.provider === "razorpay_test" && session.razorpayKeyId) {
        void openRazorpayCheckout(order, session);
      }
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : "Could not complete checkout.", "error");
    },
  });

  const completeSimulatedPaymentMutation = useMutation({
    mutationFn: (outcome: "SUCCEEDED" | "FAILED" | "CANCELLED") =>
      apiRequest("/payments/simulator/complete", {
        method: "POST",
        body: JSON.stringify({
          orderId: pendingOrder!.id,
          providerSessionId: paymentSession!.providerSessionId,
          outcome,
        }),
      }),
    onSuccess: (_, outcome) => {
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      if (outcome === "SUCCEEDED") {
        toast("Test payment confirmed! Your order is confirmed.", "success");
      } else {
        toast(`Test payment marked ${outcome.toLowerCase()}.`, "info");
      }
      router.push(`/account/orders/${pendingOrder!.id}`);
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Payment error.", "error"),
  });

  if (authLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-center text-[15px] text-[#64748B]">
        Loading checkout...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <div className="ms-card p-8 space-y-4">
          <h1 className="font-heading text-2xl font-bold text-[#101828]">Sign in to checkout</h1>
          <p className="text-[15px] text-[#64748B]">
            Your cart items will be preserved when you sign in.
          </p>
          <Link href="/login" className="inline-block pt-1">
            <Button size="lg">Sign in to Continue</Button>
          </Link>
        </div>
      </div>
    );
  }

  if (user.role !== "CUSTOMER") {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <div className="ms-card p-8 space-y-4">
          <h1 className="font-heading text-xl font-bold text-[#101828]">
            Customer Checkout Only
          </h1>
          <p className="text-[15px] text-[#64748B]">
            Operational and seller accounts cannot place customer orders.
          </p>
          <Link href={getRoleHomePath(user.role)} className="inline-block pt-1">
            <Button>Return to Your Workspace</Button>
          </Link>
        </div>
      </div>
    );
  }

  const openRazorpayCheckout = async (
    order: { id: string; orderNumber: string; totalPaise: number },
    session: { providerSessionId: string; razorpayKeyId?: string }
  ) => {
    const loadScript = () =>
      new Promise<boolean>((resolve) => {
        if ((window as unknown as { Razorpay?: unknown }).Razorpay) {
          resolve(true);
          return;
        }
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
      });

    const loaded = await loadScript();
    if (!loaded) {
      toast("Could not load Razorpay Checkout. Please try again.", "error");
      return;
    }

    const RazorpayCtor = (
      window as unknown as {
        Razorpay: new (opts: Record<string, unknown>) => { open: () => void };
      }
    ).Razorpay;
    const rzp = new RazorpayCtor({
      key: session.razorpayKeyId,
      amount: order.totalPaise,
      currency: "INR",
      name: "MarketSphere",
      description: `Test Order ${order.orderNumber}`,
      order_id: session.providerSessionId,
      prefill: {
        name: user?.fullName ?? "",
        email: user?.email ?? "",
      },
      handler: async (response: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => {
        try {
          await apiRequest("/payments/razorpay/verify", {
            method: "POST",
            body: JSON.stringify({
              orderId: order.id,
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            }),
          });
          void queryClient.invalidateQueries({ queryKey: ["orders"] });
          toast("Test payment verified! Your order is confirmed.", "success");
          router.push(`/account/orders/${order.id}`);
        } catch (err) {
          toast(
            err instanceof Error ? err.message : "Your payment is being verified.",
            "info"
          );
          router.push(`/account/orders/${order.id}`);
        }
      },
    });
    rzp.open();
  };

  if (pendingOrder && paymentSession) {
    return (
      <PageTransition className="mx-auto max-w-lg px-4 py-14">
        <div className="ms-card-premium p-8 space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#EEF0FF] px-3 py-1 text-[12px] font-semibold uppercase tracking-wider text-[#4338CA]">
            <CreditCard className="h-4 w-4" />
            Test Payment Sandbox
          </div>
          <h1 className="font-heading text-2xl font-bold text-[#101828]">
            Complete Payment for {pendingOrder.orderNumber}
          </h1>
          <p className="text-[15px] text-[#64748B]">
            Amount payable:{" "}
            <strong className="text-[#101828] font-bold ms-num">
              {formatINR(pendingOrder.totalPaise)}
            </strong>
          </p>
          <div className="rounded-[12px] bg-amber-50 border border-amber-200 p-3.5 text-[13.5px] text-amber-800">
            This is a sandbox test payment flow. No real money is charged.
          </div>
          {paymentSession.provider === "razorpay_test" ? (
            <div className="flex flex-col gap-3 pt-2">
              <Button
                size="lg"
                onClick={() => void openRazorpayCheckout(pendingOrder, paymentSession)}
              >
                Open Razorpay Test Checkout
              </Button>
              <Button
                variant="outline"
                onClick={() => router.push(`/account/orders/${pendingOrder.id}`)}
              >
                View Order Status
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5 pt-2">
              <Button
                size="lg"
                loading={completeSimulatedPaymentMutation.isPending}
                onClick={() => completeSimulatedPaymentMutation.mutate("SUCCEEDED")}
              >
                Simulate Successful Test Payment
              </Button>
              <Button
                variant="outline"
                loading={completeSimulatedPaymentMutation.isPending}
                onClick={() => completeSimulatedPaymentMutation.mutate("FAILED")}
              >
                Simulate Payment Failure
              </Button>
              <Button
                variant="ghost"
                loading={completeSimulatedPaymentMutation.isPending}
                onClick={() => completeSimulatedPaymentMutation.mutate("CANCELLED")}
              >
                Cancel Payment
              </Button>
            </div>
          )}
        </div>
      </PageTransition>
    );
  }

  const items = cartData?.items ?? [];
  const addresses = addrData?.addresses ?? [];

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PageHeader
        title="Checkout"
        subtitle="Confirm your delivery address, review items, and complete sandbox payment"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* 1. Delivery Address */}
          <div className="ms-card p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-heading text-[19px] font-bold text-[#101828] flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#EEF0FF] text-[13px] font-bold text-[#5B45F5] ms-num">
                  1
                </span>
                <MapPin className="h-4 w-4 text-[#5B45F5]" />
                Delivery Address
              </h2>
              <Button variant="outline" size="sm" onClick={() => setShowNewAddress((v) => !v)}>
                {showNewAddress ? "Cancel" : "+ Add Address"}
              </Button>
            </div>

            {showNewAddress && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-5 rounded-[14px] bg-[#F8FAFC] border border-[#E2E8F0]">
                <Input
                  label="Full name"
                  value={newAddr.fullName}
                  onChange={(e) => setNewAddr({ ...newAddr, fullName: e.target.value })}
                />
                <Input
                  label="Phone"
                  value={newAddr.phone}
                  onChange={(e) => setNewAddr({ ...newAddr, phone: e.target.value })}
                />
                <div className="sm:col-span-2">
                  <Input
                    label="Address line 1"
                    value={newAddr.line1}
                    onChange={(e) => setNewAddr({ ...newAddr, line1: e.target.value })}
                  />
                </div>
                <Input
                  label="City"
                  value={newAddr.city}
                  onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })}
                />
                <Input
                  label="State"
                  value={newAddr.state}
                  onChange={(e) => setNewAddr({ ...newAddr, state: e.target.value })}
                />
                <Input
                  label="PIN code"
                  value={newAddr.postalCode}
                  onChange={(e) => setNewAddr({ ...newAddr, postalCode: e.target.value })}
                />
                <div className="sm:col-span-2 pt-1">
                  <Button
                    size="sm"
                    loading={addAddressMutation.isPending}
                    onClick={() => addAddressMutation.mutate()}
                  >
                    Save Address
                  </Button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {addresses.map((addr) => {
                const selected = selectedAddressId === addr.id;
                return (
                  <label
                    key={addr.id}
                    className={`rounded-[14px] border p-4 cursor-pointer transition-all ${
                      selected
                        ? "border-[#5B45F5] bg-[#EEF0FF]/45 ring-2 ring-[#5B45F5]/15"
                        : "border-[#E2E8F0] hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="address"
                      checked={selected}
                      onChange={() => setSelectedAddressId(addr.id)}
                      className="sr-only"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-heading font-semibold text-[15px] text-[#101828]">
                        {addr.fullName}
                      </p>
                      {selected && <CheckCircle2 className="h-4 w-4 text-[#5B45F5] shrink-0" />}
                    </div>
                    <p className="text-[13.5px] text-[#344054] mt-1">
                      {addr.line1}, {addr.city}, {addr.state} - {addr.postalCode}
                    </p>
                    <p className="text-[13px] text-[#64748B] mt-1 ms-num">Phone: {addr.phone}</p>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 2. Items Review */}
          <div className="ms-card p-6 space-y-4">
            <h2 className="font-heading text-[19px] font-bold text-[#101828] flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#EEF0FF] text-[13px] font-bold text-[#5B45F5] ms-num">
                2
              </span>
              Review Items ({items.length})
            </h2>
            <div className="divide-y divide-[#E2E8F0]">
              {items.map((item) => (
                <div key={item.id} className="flex justify-between items-center gap-4 py-3.5">
                  <div>
                    <p className="font-semibold text-[15px] text-[#101828]">{item.productName}</p>
                    <p className="text-[13.5px] text-[#64748B] ms-num">
                      {item.variantTitle} × {item.quantity}
                    </p>
                  </div>
                  <span className="font-heading font-bold text-[15.5px] text-[#101828] ms-num">
                    {formatINR(item.unitPricePaise * item.quantity)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 3. Coupon & Final Summary */}
        <div className="lg:col-span-4 lg:sticky lg:top-24 ms-glass-card rounded-[20px] p-6 space-y-5">
          <h2 className="font-heading text-[20px] font-bold text-[#101828]">Payment Summary</h2>

          <div className="flex gap-2">
            <div className="relative flex-1">
              <Tag className="h-4 w-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="Coupon code"
                className="w-full h-10 pl-9 pr-3 rounded-[10px] border border-[#E2E8F0] bg-white text-[14px] text-[#101828]"
              />
            </div>
            <Button
              variant="outline"
              size="md"
              onClick={() => setAppliedCoupon(couponInput.trim())}
            >
              Apply
            </Button>
          </div>
          {cartData?.couponError && (
            <p className="text-[13px] font-medium text-[#DC2626]">{cartData.couponError}</p>
          )}

          {cartData?.pricing && (
            <div className="space-y-3 text-[15px] border-t border-[#E2E8F0] pt-4 ms-num">
              <div className="flex justify-between text-[#64748B]">
                <span>Subtotal</span>
                <span className="font-medium text-[#101828]">
                  {formatINR(cartData.pricing.subtotalPaise)}
                </span>
              </div>
              {cartData.pricing.discountPaise > 0 && (
                <div className="flex justify-between text-[#059669]">
                  <span>Discount ({appliedCoupon})</span>
                  <span className="font-medium">-{formatINR(cartData.pricing.discountPaise)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#64748B]">
                <span>Shipping</span>
                <span className="font-medium text-[#101828]">
                  {cartData.pricing.shippingPaise === 0
                    ? "Free"
                    : formatINR(cartData.pricing.shippingPaise)}
                </span>
              </div>
              <div className="flex justify-between items-baseline pt-3 border-t border-[#E2E8F0]">
                <span className="font-heading font-bold text-[16px] text-[#101828]">
                  Payable Total
                </span>
                <span className="font-heading font-extrabold text-[22px] text-[#101828]">
                  {formatINR(cartData.pricing.totalPaise)}
                </span>
              </div>
            </div>
          )}

          <Button
            size="lg"
            className="w-full whitespace-nowrap"
            disabled={!selectedAddressId || items.length === 0 || placeOrderMutation.isPending}
            loading={placeOrderMutation.isPending}
            onClick={() => placeOrderMutation.mutate()}
          >
            {!placeOrderMutation.isPending && <ShieldCheck className="h-4 w-4 shrink-0" />}
            {placeOrderMutation.isPending
              ? "Preparing your payment..."
              : "Confirm & Proceed to Payment"}
          </Button>
        </div>
      </div>
    </PageTransition>
  );
}
