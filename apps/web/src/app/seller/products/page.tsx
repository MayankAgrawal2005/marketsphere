"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Upload } from "lucide-react";
import { formatINR } from "@marketsphere/shared";
import { apiRequest, resolveImageUrl } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

interface SellerProduct {
  id: string;
  name: string;
  slug: string;
  status: string;
  category: { id: string; name: string };
  images: { id: string; publicUrl: string }[];
  variants: {
    id: string;
    sku: string;
    title: string;
    pricePaise: number;
    inventoryBalances: { onHandQty: number; reservedQty: number; committedQty: number }[];
  }[];
}

export default function SellerProductsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    name: "",
    categoryId: "",
    description: "",
    sku: "",
    variantTitle: "Standard",
    priceRupees: "999",
    status: "ACTIVE" as "ACTIVE" | "DRAFT",
  });

  const { data: catData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiRequest<{ categories: { id: string; name: string }[] }>("/categories"),
  });

  const { data, isLoading } = useQuery({
    queryKey: ["seller", "products"],
    queryFn: () => apiRequest<{ products: SellerProduct[] }>("/catalog/seller/products"),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest("/catalog/seller/products", {
        method: "POST",
        body: JSON.stringify({
          name: form.name,
          categoryId: form.categoryId || catData?.categories[0]?.id,
          description: form.description,
          status: form.status,
          variants: [
            {
              sku: form.sku,
              title: form.variantTitle,
              pricePaise: Math.round(Number(form.priceRupees) * 100),
            },
          ],
        }),
      }),
    onSuccess: () => {
      setShowCreate(false);
      void queryClient.invalidateQueries({ queryKey: ["seller", "products"] });
      toast("Product created.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not create product.", "error"),
  });

  const uploadMutation = useMutation({
    mutationFn: async ({ productId, file }: { productId: string; file: File }) => {
      const fd = new FormData();
      fd.append("image", file);
      return apiRequest(`/uploads/products/${productId}/images`, {
        method: "POST",
        body: fd,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["seller", "products"] });
      toast("Product image uploaded.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Image upload failed.", "error"),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "ACTIVE" | "INACTIVE" }) =>
      apiRequest(`/catalog/seller/products/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["seller", "products"] }),
  });

  return (
    <PortalShell title="Products & SKUs" allowedRoles={["SELLER"]} navItems={SELLER_NAV}>
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-bold text-slate-900">Your Listings ({data?.products.length ?? 0})</h2>
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" /> Add Product
          </Button>
        </div>

        {isLoading ? (
          <p className="text-sm text-slate-500">Loading products...</p>
        ) : (
          <div className="space-y-3">
            {(data?.products ?? []).map((p) => {
              const img = resolveImageUrl(p.images[0]?.publicUrl);
              const totalAvail = p.variants.reduce(
                (sum, v) =>
                  sum +
                  v.inventoryBalances.reduce(
                    (s, b) => s + Math.max(0, b.onHandQty - b.reservedQty - b.committedQty),
                    0
                  ),
                0
              );
              return (
                <div
                  key={p.id}
                  className="rounded-2xl bg-white p-4 border border-slate-200 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-4">
                    <div className="h-16 w-16 rounded-xl bg-slate-100 overflow-hidden shrink-0">
                      {img && <img src={img} alt={p.name} className="h-full w-full object-cover" />}
                    </div>
                    <div>
                      <p className="font-bold text-slate-900">{p.name}</p>
                      <p className="text-xs text-slate-500">
                        {p.category.name} · {p.variants.length} variant(s) · {totalAvail} available
                      </p>
                      {p.variants[0] && (
                        <p className="text-xs font-medium text-slate-700 mt-0.5">
                          SKU {p.variants[0].sku} · {formatINR(p.variants[0].pricePaise)}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge status={p.status}>{p.status}</Badge>
                    <label className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      Image
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) uploadMutation.mutate({ productId: p.id, file });
                        }}
                      />
                    </label>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        toggleStatusMutation.mutate({
                          id: p.id,
                          status: p.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
                        })
                      }
                    >
                      {p.status === "ACTIVE" ? "Deactivate" : "Activate"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={showCreate} onClose={() => setShowCreate(false)} title="Add New Product">
        <div className="space-y-3">
          <Input
            label="Product Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
            <select
              value={form.categoryId || catData?.categories[0]?.id || ""}
              onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
            >
              {(catData?.categories ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="SKU"
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
            />
            <Input
              label="Price (INR)"
              type="number"
              value={form.priceRupees}
              onChange={(e) => setForm({ ...form, priceRupees: e.target.value })}
            />
          </div>
          <textarea
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Product description (min 10 characters)"
            className="w-full rounded-lg border border-slate-300 p-3 text-sm"
          />
          <Button
            className="w-full"
            loading={createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            Create Product
          </Button>
        </div>
      </Dialog>
    </PortalShell>
  );
}
