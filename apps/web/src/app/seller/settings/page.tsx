"use client";

import React, { useState, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

export default function SellerSettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data } = useQuery({
    queryKey: ["seller", "me"],
    queryFn: () =>
      apiRequest<{
        seller: {
          storeName: string;
          description: string;
          contactPhone: string;
          businessAddress: string;
          status: string;
        };
      }>("/sellers/me"),
  });

  const [form, setForm] = useState({
    storeName: "",
    description: "",
    contactPhone: "",
    businessAddress: "",
  });

  useEffect(() => {
    if (data?.seller) {
      setForm({
        storeName: data.seller.storeName,
        description: data.seller.description ?? "",
        contactPhone: data.seller.contactPhone,
        businessAddress: data.seller.businessAddress,
      });
    }
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiRequest("/sellers/me", {
        method: "PATCH",
        body: JSON.stringify(form),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["seller", "me"] });
      void queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      toast("Store settings updated.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Update failed.", "error"),
  });

  return (
    <PortalShell title="Store Settings" allowedRoles={["SELLER"]} navItems={SELLER_NAV}>
      <div className="max-w-2xl rounded-2xl bg-white p-6 border border-slate-200 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-slate-900">Store Profile</h2>
          {data?.seller && <Badge status={data.seller.status}>{data.seller.status}</Badge>}
        </div>
        <Input
          label="Store Name"
          value={form.storeName}
          onChange={(e) => setForm({ ...form, storeName: e.target.value })}
        />
        <Input
          label="Contact Phone"
          value={form.contactPhone}
          onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
        />
        <Input
          label="Business Address"
          value={form.businessAddress}
          onChange={(e) => setForm({ ...form, businessAddress: e.target.value })}
        />
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Store Description</label>
          <textarea
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full rounded-lg border border-slate-300 p-3 text-sm"
          />
        </div>
        <Button loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
          Save Store Settings
        </Button>
      </div>
    </PortalShell>
  );
}
