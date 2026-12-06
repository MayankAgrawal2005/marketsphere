"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { formatINR, formatISTDate } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

export default function SellerPromotionsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    code: "",
    name: "",
    type: "PERCENTAGE" as "PERCENTAGE" | "FIXED_AMOUNT",
    value: "10",
    minOrderRupees: "500",
    maxDiscountRupees: "500",
    daysValid: "30",
    totalUsageLimit: "100",
  });

  const { data } = useQuery({
    queryKey: ["seller", "promotions"],
    queryFn: () =>
      apiRequest<{
        promotions: {
          id: string;
          code: string;
          name: string;
          type: string;
          value: number;
          minOrderPaise: number;
          usedCount: number;
          totalUsageLimit: number | null;
          expiresAt: string;
          isActive: boolean;
        }[];
      }>("/promotions"),
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + Number(form.daysValid) * 86400_000);
      return apiRequest("/promotions", {
        method: "POST",
        body: JSON.stringify({
          code: form.code.trim().toUpperCase(),
          name: form.name.trim(),
          type: form.type,
          value:
            form.type === "PERCENTAGE"
              ? Math.round(Number(form.value) * 100)
              : Math.round(Number(form.value) * 100),
          minOrderPaise: Math.round(Number(form.minOrderRupees) * 100),
          maxDiscountPaise: form.maxDiscountRupees
            ? Math.round(Number(form.maxDiscountRupees) * 100)
            : null,
          startsAt: now.toISOString(),
          expiresAt: expiresAt.toISOString(),
          totalUsageLimit: Number(form.totalUsageLimit) || null,
        }),
      });
    },
    onSuccess: () => {
      setShowCreate(false);
      void queryClient.invalidateQueries({ queryKey: ["seller", "promotions"] });
      toast("Store promotion created.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not create promotion.", "error"),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiRequest(`/promotions/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["seller", "promotions"] }),
  });

  return (
    <PortalShell title="Store Promotions" allowedRoles={["SELLER"]} navItems={SELLER_NAV}>
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <p className="text-sm text-slate-600">Create store-specific coupons validated at checkout.</p>
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" /> Create Coupon
          </Button>
        </div>

        <div className="space-y-3">
          {(data?.promotions ?? []).map((p) => (
            <div key={p.id} className="rounded-2xl bg-white p-5 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-bold text-slate-900">
                  <span className="font-mono text-indigo-600 mr-2">{p.code}</span>
                  {p.name}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {p.type === "PERCENTAGE" ? `${p.value / 100}% off` : `${formatINR(p.value)} off`} · Min order{" "}
                  {formatINR(p.minOrderPaise)} · Used {p.usedCount}
                  {p.totalUsageLimit ? `/${p.totalUsageLimit}` : ""} · Expires {formatISTDate(p.expiresAt)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge status={p.isActive ? "ACTIVE" : "INACTIVE"}>
                  {p.isActive ? "Active" : "Inactive"}
                </Badge>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => toggleMutation.mutate({ id: p.id, isActive: !p.isActive })}
                >
                  {p.isActive ? "Pause" : "Activate"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <Dialog open={showCreate} onClose={() => setShowCreate(false)} title="Create Store Promotion">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Coupon Code"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="SAVE15"
            />
            <Input
              label="Promotion Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Type</label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as "PERCENTAGE" | "FIXED_AMOUNT" })}
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
              >
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="FIXED_AMOUNT">Fixed Amount (INR)</option>
              </select>
            </div>
            <Input
              label={form.type === "PERCENTAGE" ? "Percentage (e.g. 10)" : "Amount (INR)"}
              type="number"
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Min Order (INR)"
              type="number"
              value={form.minOrderRupees}
              onChange={(e) => setForm({ ...form, minOrderRupees: e.target.value })}
            />
            <Input
              label="Max Discount (INR)"
              type="number"
              value={form.maxDiscountRupees}
              onChange={(e) => setForm({ ...form, maxDiscountRupees: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Valid Days"
              type="number"
              value={form.daysValid}
              onChange={(e) => setForm({ ...form, daysValid: e.target.value })}
            />
            <Input
              label="Usage Limit"
              type="number"
              value={form.totalUsageLimit}
              onChange={(e) => setForm({ ...form, totalUsageLimit: e.target.value })}
            />
          </div>
          <Button className="w-full" loading={createMutation.isPending} onClick={() => createMutation.mutate()}>
            Create Promotion
          </Button>
        </div>
      </Dialog>
    </PortalShell>
  );
}
