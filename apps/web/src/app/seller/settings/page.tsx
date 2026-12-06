"use client";

import React, { useState, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Store, CheckCircle2, AlertCircle } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import { PageTransition } from "@/components/ui/Motion";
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
          slug: string;
          description: string;
          contactEmail?: string;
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

  const isDirty =
    !!data?.seller &&
    (form.storeName !== data.seller.storeName ||
      form.description !== (data.seller.description ?? "") ||
      form.contactPhone !== data.seller.contactPhone ||
      form.businessAddress !== data.seller.businessAddress);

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
    <PortalShell
      title="Store Settings"
      subtitle="Manage your public storefront identity and business contact information"
      allowedRoles={["SELLER"]}
      navItems={SELLER_NAV}
    >
      <PageTransition className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 ms-card p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
            <div>
              <h2 className="font-heading text-[20px] font-bold text-[#101828]">Store Profile</h2>
              <p className="text-[14px] text-[#64748B]">
                Changes appear on your public MarketSphere storefront.
              </p>
            </div>
            {data?.seller && <Badge status={data.seller.status}>{data.seller.status}</Badge>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
            <div className="sm:col-span-2">
              <Input
                label="Business Address"
                value={form.businessAddress}
                onChange={(e) => setForm({ ...form, businessAddress: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <Textarea
                label="Store Description"
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Tell customers about your brand, quality standards, and specialties..."
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0]">
            <div className="text-[13.5px]">
              {isDirty ? (
                <span className="inline-flex items-center gap-1.5 text-[#D97706] font-medium">
                  <AlertCircle className="h-4 w-4" />
                  You have unsaved changes
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[#059669] font-medium">
                  <CheckCircle2 className="h-4 w-4" />
                  All changes saved
                </span>
              )}
            </div>
            <Button
              loading={saveMutation.isPending}
              disabled={!isDirty}
              onClick={() => saveMutation.mutate()}
            >
              Save Store Settings
            </Button>
          </div>
        </div>

        {/* Store Identity Preview */}
        <div className="lg:col-span-4 ms-glass-card rounded-[20px] p-6 space-y-4">
          <p className="text-[12px] font-semibold uppercase tracking-wider text-[#5B45F5]">
            Storefront Preview
          </p>
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#EEF0FF] text-[#5B45F5]">
              <Store className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h3 className="font-heading text-[18px] font-bold text-[#101828] truncate">
                {form.storeName || "Your Store Name"}
              </h3>
              {data?.seller?.slug && (
                <p className="text-[13px] text-[#64748B] truncate">/sellers/{data.seller.slug}</p>
              )}
            </div>
          </div>
          <p className="text-[14px] text-[#344054] leading-relaxed">
            {form.description || "Add a store description so shoppers know what makes your catalog unique."}
          </p>
          <div className="pt-3 border-t border-[#E2E8F0] text-[13px] text-[#64748B] space-y-1">
            <p className="truncate">
              <strong className="text-[#344054]">Address:</strong> {form.businessAddress || "—"}
            </p>
            <p className="ms-num">
              <strong className="text-[#344054]">Phone:</strong> {form.contactPhone || "—"}
            </p>
          </div>
        </div>
      </PageTransition>
    </PortalShell>
  );
}
