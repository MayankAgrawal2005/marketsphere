"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { formatINR, formatISTDate } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, ADMIN_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

export default function AdminPromotionsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    code: "",
    name: "",
    type: "PERCENTAGE" as "PERCENTAGE" | "FIXED_AMOUNT",
    value: "10",
    minOrderRupees: "999",
    maxDiscountRupees: "500",
    daysValid: "30",
    totalUsageLimit: "500",
  });

  const { data } = useQuery({
    queryKey: ["admin", "promotions"],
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
          expiresAt: string;
          isActive: boolean;
          seller?: { storeName: string } | null;
        }[];
      }>("/promotions"),
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const now = new Date();
      return apiRequest("/promotions", {
        method: "POST",
        body: JSON.stringify({
          code: form.code.trim().toUpperCase(),
          name: form.name.trim(),
          type: form.type,
          value: Math.round(Number(form.value) * 100),
          minOrderPaise: Math.round(Number(form.minOrderRupees) * 100),
          maxDiscountPaise: form.maxDiscountRupees
            ? Math.round(Number(form.maxDiscountRupees) * 100)
            : null,
          startsAt: now.toISOString(),
          expiresAt: new Date(now.getTime() + Number(form.daysValid) * 86400_000).toISOString(),
          totalUsageLimit: Number(form.totalUsageLimit) || null,
        }),
      });
    },
    onSuccess: () => {
      setShowCreate(false);
      void queryClient.invalidateQueries({ queryKey: ["admin", "promotions"] });
      toast("Marketplace promotion created.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not create promotion.", "error"),
  });

  return (
    <PortalShell title="Promotions" allowedRoles={["MARKETPLACE_ADMIN"]} navItems={ADMIN_NAV}>
      <div className="space-y-4">
        <div className="flex justify-end">
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" /> Create Global Promotion
          </Button>
        </div>

        <div className="space-y-2">
          {(data?.promotions ?? []).map((p) => (
            <div key={p.id} className="rounded-2xl bg-white p-4 border border-slate-200 flex items-center justify-between">
              <div>
                <p className="font-bold text-slate-900">
                  <span className="font-mono text-indigo-600 mr-2">{p.code}</span>
                  {p.name}
                </p>
                <p className="text-xs text-slate-500">
                  {p.seller ? `Seller: ${p.seller.storeName}` : "Marketplace-wide"} · Min{" "}
                  {formatINR(p.minOrderPaise)} · Used {p.usedCount} · Expires {formatISTDate(p.expiresAt)}
                </p>
              </div>
              <Badge status={p.isActive ? "ACTIVE" : "INACTIVE"}>
                {p.isActive ? "Active" : "Inactive"}
              </Badge>
            </div>
          ))}
        </div>
      </div>

      <Dialog open={showCreate} onClose={() => setShowCreate(false)} title="Create Marketplace Promotion">
        <div className="space-y-3">
          <Input
            label="Coupon Code"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
          />
          <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Value (% or INR)"
              type="number"
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
            />
            <Input
              label="Min Order (INR)"
              type="number"
              value={form.minOrderRupees}
              onChange={(e) => setForm({ ...form, minOrderRupees: e.target.value })}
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
