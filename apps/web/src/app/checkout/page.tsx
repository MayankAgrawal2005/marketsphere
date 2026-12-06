"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, MapPin, Tag, CreditCard } from "lucide-react";
import { formatINR } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { getRoleHomePath } from "@/components/ui/PortalShell";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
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

  // Payment step state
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
        items: { id: string; productName: string; variantTitle: string; quantity: number; unitPricePaise: number }[];
        pricing: { subtotalPaise: number; discountPaise: number; shippingPaise: number; totalPaise: number };
        couponError: string | null;
      }>(`/cart${appliedCoupon ? `?coupon=${encodeURIComponent(appliedCoupon)}` : ""}`),
    enabled: !!user,
  });

  const { data: addrData, refetch: refetchAddresses } = useQuery({
    queryKey: ["addresses"],
    queryFn: () => apiRequest<{ addresses: Address[] }>("/users/me/addresses"),
    enabled: !!user,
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
    onError: (err) => toast(err instanceof Error ? err.message : "Could not save address.", "error"),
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
        router.push(`/account/orders/${pendingOrder!.id}`);
      } else {
        toast(`Test payment marked ${outcome.toLowerCase()}.`, "info");
        router.push(`/account/orders/${pendingOrder!.id}`);
      }
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Payment error.", "error"),
  });

  if (authLoading) return <div className="p-10 text-center text-sm text-slate-500">Loading...</div>;

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">Sign in to checkout</h1>
        <p className="text-sm text-slate-600">Your cart items will be preserved when you sign in.</p>
        <Link href="/login">
          <Button size="lg">Sign in to Continue</Button>
        </Link>
      </div>
    );
  }

  if (user.role !== "CUSTOMER") {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Customer Checkout Only</h1>
        <p className="text-sm text-slate-600">
          Operational and seller accounts cannot place customer orders.
        </p>
        <Link href={getRoleHomePath(user.role)}>
          <Button>Return to Your Workspace</Button>
        </Link>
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

    const RazorpayCtor = (window as unknown as { Razorpay: new (opts: Record<string, unknown>) => { open: () => void } }).Razorpay;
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
      <div className="mx-auto max-w-lg px-4 py-12">
        <div className="rounded-2xl bg-white p-8 border border-slate-200 shadow-xs space-y-5">
          <div className="flex items-center gap-2 text-indigo-600">
            <CreditCard className="h-5 w-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">Test Payment Sandbox</span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Complete Test Payment for {pendingOrder.orderNumber}
          </h1>
          <p className="text-sm text-slate-600">
            Amount payable: <strong className="text-slate-900">{formatINR(pendingOrder.totalPaise)}</strong>
          </p>
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
            This is a sandbox test payment flow. No real money is charged.
          </div>
          {paymentSession.provider === "razorpay_test" ? (
            <div className="flex flex-col gap-2.5 pt-2">
              <Button size="lg" onClick={() => void openRazorpayCheckout(pendingOrder, paymentSession)}>
                Open Razorpay Test Checkout
              </Button>
              <Button variant="ghost" onClick={() => router.push(`/account/orders/${pendingOrder.id}`)}>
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
      </div>
    );
  }

  const items = cartData?.items ?? [];
  const addresses = addrData?.addresses ?? [];

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Checkout</h1>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          {/* 1. Delivery Address */}
          <div className="rounded-2xl bg-white p-6 border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <MapPin className="h-4 w-4 text-indigo-600" />
                Delivery Address
              </h2>
              <Button variant="outline" size="sm" onClick={() => setShowNewAddress((v) => !v)}>
                {showNewAddress ? "Cancel" : "+ Add Address"}
              </Button>
            </div>

            {showNewAddress && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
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
                <div className="sm:col-span-2">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {addresses.map((addr) => (
                <label
                  key={addr.id}
                  className={`rounded-xl border p-4 cursor-pointer transition-colors ${
                    selectedAddressId === addr.id
                      ? "border-indigo-600 bg-indigo-50/40"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="address"
                    checked={selectedAddressId === addr.id}
                    onChange={() => setSelectedAddressId(addr.id)}
                    className="sr-only"
                  />
                  <p className="font-semibold text-sm text-slate-900">{addr.fullName}</p>
                  <p className="text-xs text-slate-600 mt-1">
                    {addr.line1}, {addr.city}, {addr.state} - {addr.postalCode}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">Phone: {addr.phone}</p>
                </label>
              ))}
            </div>
          </div>

          {/* 2. Items Review */}
          <div className="rounded-2xl bg-white p-6 border border-slate-200 space-y-3">
            <h2 className="font-bold text-slate-900">Review Items ({items.length})</h2>
            {items.map((item) => (
              <div key={item.id} className="flex justify-between text-sm py-2 border-b border-slate-100 last:border-0">
                <div>
                  <p className="font-medium text-slate-900">{item.productName}</p>
                  <p className="text-xs text-slate-500">
                    {item.variantTitle} × {item.quantity}
                  </p>
                </div>
                <span className="font-semibold text-slate-900">
                  {formatINR(item.unitPricePaise * item.quantity)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 3. Coupon & Final Summary */}
        <div className="rounded-2xl bg-white p-6 border border-slate-200 h-fit space-y-5">
          <h2 className="text-lg font-bold text-slate-900">Payment Summary</h2>

          <div className="flex gap-2">
            <div className="relative flex-1">
              <Tag className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="Coupon code"
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAppliedCoupon(couponInput.trim())}
            >
              Apply
            </Button>
          </div>
          {cartData?.couponError && (
            <p className="text-xs text-rose-600">{cartData.couponError}</p>
          )}

          {cartData?.pricing && (
            <div className="space-y-2 text-sm border-t border-slate-100 pt-4">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>{formatINR(cartData.pricing.subtotalPaise)}</span>
              </div>
              {cartData.pricing.discountPaise > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({appliedCoupon})</span>
                  <span>-{formatINR(cartData.pricing.discountPaise)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Shipping</span>
                <span>
                  {cartData.pricing.shippingPaise === 0
                    ? "Free"
                    : formatINR(cartData.pricing.shippingPaise)}
                </span>
              </div>
              <div className="flex justify-between font-bold text-base text-slate-900 pt-2 border-t border-slate-200">
                <span>Payable Total</span>
                <span>{formatINR(cartData.pricing.totalPaise)}</span>
              </div>
            </div>
          )}

          <Button
            size="lg"
            className="w-full"
            disabled={!selectedAddressId || items.length === 0}
            loading={placeOrderMutation.isPending}
            onClick={() => placeOrderMutation.mutate()}
          >
            <ShieldCheck className="h-4 w-4" />
            Confirm & Proceed to Payment
          </Button>
        </div>
      </div>
    </div>
  );
}
