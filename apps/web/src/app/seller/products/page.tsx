"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Upload, Trash2, Star, Search, Truck, Loader2, ImageOff } from "lucide-react";
import { formatINR } from "@marketsphere/shared";
import { apiRequest, resolveImageUrl } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

interface SellerVariant {
  id: string;
  sku: string;
  title: string;
  size?: string | null;
  color?: string | null;
  pricePaise: number;
  compareAtPaise?: number | null;
  inventoryBalances: { onHandQty: number; reservedQty: number; committedQty: number }[];
  inboundItems?: { expectedQty: number; receivedQty: number }[];
}

interface SellerProduct {
  id: string;
  name: string;
  slug: string;
  brand?: string | null;
  description: string;
  status: string;
  category: { id: string; name: string };
  images: { id: string; publicUrl: string; isCover: boolean }[];
  variants: SellerVariant[];
}

export default function SellerProductsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [editingProduct, setEditingProduct] = useState<SellerProduct | null>(null);
  const [variantModalProductId, setVariantModalProductId] = useState<string | null>(null);
  const [imageModalProductId, setImageModalProductId] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: "",
    brand: "",
    categoryId: "",
    description: "",
    materialOrModel: "",
    sku: "",
    variantTitle: "Standard",
    size: "",
    color: "",
    priceRupees: "999",
    compareAtRupees: "",
    status: "ACTIVE" as "ACTIVE" | "DRAFT",
  });

  const [newVariant, setNewVariant] = useState({
    sku: "",
    title: "",
    size: "",
    color: "",
    priceRupees: "999",
  });

  const { data: catData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiRequest<{ categories: { id: string; name: string; slug: string }[] }>("/categories"),
  });

  const { data, isLoading } = useQuery({
    queryKey: ["seller", "products"],
    queryFn: () => apiRequest<{ products: SellerProduct[] }>("/catalog/seller/products"),
  });

  const variantModalProduct =
    (data?.products ?? []).find((p) => p.id === variantModalProductId) ?? null;
  const imageModalProduct =
    (data?.products ?? []).find((p) => p.id === imageModalProductId) ?? null;

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest("/catalog/seller/products", {
        method: "POST",
        body: JSON.stringify({
          name: form.name,
          brand: form.brand || undefined,
          categoryId: form.categoryId || catData?.categories[0]?.id,
          description: form.description,
          attributes: form.materialOrModel ? { spec: form.materialOrModel } : undefined,
          status: form.status,
          variants: [
            {
              sku: form.sku,
              title: form.variantTitle || "Standard",
              size: form.size || undefined,
              color: form.color || undefined,
              pricePaise: Math.round(Number(form.priceRupees) * 100),
              compareAtPaise: form.compareAtRupees
                ? Math.round(Number(form.compareAtRupees) * 100)
                : null,
            },
          ],
        }),
      }),
    onSuccess: () => {
      setShowCreate(false);
      void queryClient.invalidateQueries({ queryKey: ["seller", "products"] });
      toast("Product created with 0 initial stock. Use Stock Shipments to replenish.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not create product.", "error"),
  });

  const editMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/catalog/seller/products/${editingProduct!.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editingProduct!.name,
          brand: editingProduct!.brand,
          description: editingProduct!.description,
          categoryId: editingProduct!.category.id,
        }),
      }),
    onSuccess: () => {
      setEditingProduct(null);
      void queryClient.invalidateQueries({ queryKey: ["seller", "products"] });
      toast("Product updated.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Update failed.", "error"),
  });

  const addVariantMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/catalog/seller/products/${variantModalProduct!.id}/variants`, {
        method: "POST",
        body: JSON.stringify({
          sku: newVariant.sku,
          title: newVariant.title,
          size: newVariant.size || undefined,
          color: newVariant.color || undefined,
          pricePaise: Math.round(Number(newVariant.priceRupees) * 100),
        }),
      }),
    onSuccess: () => {
      setVariantModalProductId(null);
      setNewVariant({ sku: "", title: "", size: "", color: "", priceRupees: "999" });
      void queryClient.invalidateQueries({ queryKey: ["seller", "products"] });
      toast("Variant added.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not add variant.", "error"),
  });

  const uploadMutation = useMutation({
    mutationFn: async ({ productId, file }: { productId: string; file: File }) => {
      const fd = new FormData();
      fd.append("image", file);
      return apiRequest<{ image: SellerProduct["images"][number] }>(
        `/uploads/products/${productId}/images`,
        {
          method: "POST",
          body: fd,
        }
      );
    },
    onSuccess: (res, vars) => {
      queryClient.setQueryData<{ products: SellerProduct[] }>(["seller", "products"], (old) => {
        if (!old) return old;
        return {
          products: old.products.map((p) =>
            p.id === vars.productId ? { ...p, images: [...p.images, res.image] } : p
          ),
        };
      });
      void queryClient.invalidateQueries({ queryKey: ["seller", "products"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["product"] });
      toast("Image uploaded successfully.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Image upload failed.", "error"),
  });

  const deleteImageMutation = useMutation({
    mutationFn: ({ productId, imageId }: { productId: string; imageId: string }) =>
      apiRequest<{ deleted: boolean; images: SellerProduct["images"] }>(
        `/uploads/products/${productId}/images/${imageId}`,
        { method: "DELETE" }
      ),
    onMutate: async ({ productId, imageId }) => {
      await queryClient.cancelQueries({ queryKey: ["seller", "products"] });
      const previous = queryClient.getQueryData<{ products: SellerProduct[] }>([
        "seller",
        "products",
      ]);
      queryClient.setQueryData<{ products: SellerProduct[] }>(["seller", "products"], (old) => {
        if (!old) return old;
        return {
          products: old.products.map((p) => {
            if (p.id !== productId) return p;
            const remaining = p.images.filter((i) => i.id !== imageId);
            if (remaining.length > 0 && !remaining.some((i) => i.isCover)) {
              remaining[0] = { ...remaining[0]!, isCover: true };
            }
            return { ...p, images: remaining };
          }),
        };
      });
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(["seller", "products"], ctx.previous);
      }
      toast("We couldn't remove this image. Please try again.", "error");
    },
    onSuccess: (res, vars) => {
      queryClient.setQueryData<{ products: SellerProduct[] }>(["seller", "products"], (old) => {
        if (!old) return old;
        return {
          products: old.products.map((p) =>
            p.id === vars.productId ? { ...p, images: res.images } : p
          ),
        };
      });
      void queryClient.invalidateQueries({ queryKey: ["seller", "products"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["product"] });
      toast("Image removed.", "info");
    },
  });

  const setCoverMutation = useMutation({
    mutationFn: ({
      productId,
      imageIds,
      coverImageId,
    }: {
      productId: string;
      imageIds: string[];
      coverImageId: string;
    }) =>
      apiRequest<{ images: SellerProduct["images"] }>(
        `/uploads/products/${productId}/images/reorder`,
        {
          method: "PATCH",
          body: JSON.stringify({ imageIds, coverImageId }),
        }
      ),
    onSuccess: (res, vars) => {
      queryClient.setQueryData<{ products: SellerProduct[] }>(["seller", "products"], (old) => {
        if (!old) return old;
        return {
          products: old.products.map((p) =>
            p.id === vars.productId ? { ...p, images: res.images } : p
          ),
        };
      });
      void queryClient.invalidateQueries({ queryKey: ["seller", "products"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["product"] });
      toast("Cover image updated.", "success");
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "ACTIVE" | "INACTIVE" }) =>
      apiRequest(`/catalog/seller/products/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["seller", "products"] }),
  });

  const filtered = (data?.products ?? []).filter((p) => {
    const matchesSearch =
      !search.trim() ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.variants.some((v) => v.sku.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = !statusFilter || p.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <PortalShell
      title="Products & SKUs"
      subtitle="Create listings, manage variants & images, and monitor stock"
      allowedRoles={["SELLER"]}
      navItems={SELLER_NAV}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative w-64">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search product or SKU..."
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-sm"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="DRAFT">Draft</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </div>
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" /> Add Product
          </Button>
        </div>

        {isLoading ? (
          <p className="text-sm text-slate-500">Loading products...</p>
        ) : (
          <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">SKUs / Price</th>
                  <th className="px-4 py-3">Available</th>
                  <th className="px-4 py-3">Incoming</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const cover = p.images.find((i) => i.isCover) ?? p.images[0];
                  const img = resolveImageUrl(cover?.publicUrl);
                  const totalAvail = p.variants.reduce(
                    (sum, v) =>
                      sum +
                      v.inventoryBalances.reduce(
                        (s, b) => s + Math.max(0, b.onHandQty - b.reservedQty - b.committedQty),
                        0
                      ),
                    0
                  );
                  const totalIncoming = p.variants.reduce(
                    (sum, v) =>
                      sum +
                      (v.inboundItems ?? []).reduce(
                        (s, i) => s + Math.max(0, i.expectedQty - i.receivedQty),
                        0
                      ),
                    0
                  );
                  const minPrice = Math.min(...p.variants.map((v) => v.pricePaise));

                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-12 w-12 rounded-lg bg-slate-100 overflow-hidden shrink-0">
                            {img && <img src={img} alt={p.name} className="h-full w-full object-cover" />}
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900">{p.name}</p>
                            {p.brand && <p className="text-xs text-slate-500">{p.brand}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{p.category.name}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{formatINR(minPrice)}</p>
                        <p className="text-xs text-slate-500">{p.variants.length} variant(s)</p>
                      </td>
                      <td className="px-4 py-3 font-semibold">{totalAvail}</td>
                      <td className="px-4 py-3 text-indigo-600 font-medium">{totalIncoming}</td>
                      <td className="px-4 py-3">
                        <Badge status={p.status}>{p.status}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => setEditingProduct(p)}>
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setVariantModalProductId(p.id)}
                          >
                            Variants
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setImageModalProductId(p.id)}
                          >
                            Images ({p.images.length})
                          </Button>
                          <Link href="/seller/shipments">
                            <Button size="sm" variant="ghost">
                              <Truck className="h-3.5 w-3.5" /> Send Stock
                            </Button>
                          </Link>
                          <Button
                            size="sm"
                            variant="outline"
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
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Product Dialog */}
      <Dialog open={showCreate} onClose={() => setShowCreate(false)} title="Create New Product">
        <div className="space-y-3 max-h-[75vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Product Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Input
              label="Brand (optional)"
              value={form.brand}
              onChange={(e) => setForm({ ...form, brand: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Listing Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as "ACTIVE" | "DRAFT" })}
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
              >
                <option value="ACTIVE">Active (Out of stock until received)</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Primary SKU"
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
            />
            <Input
              label="Variant Title"
              value={form.variantTitle}
              onChange={(e) => setForm({ ...form, variantTitle: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Size / Model (optional)"
              value={form.size}
              onChange={(e) => setForm({ ...form, size: e.target.value })}
            />
            <Input
              label="Color / Material (optional)"
              value={form.color}
              onChange={(e) => setForm({ ...form, color: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Selling Price (INR)"
              type="number"
              value={form.priceRupees}
              onChange={(e) => setForm({ ...form, priceRupees: e.target.value })}
            />
            <Input
              label="Original MRP (INR, optional)"
              type="number"
              value={form.compareAtRupees}
              onChange={(e) => setForm({ ...form, compareAtRupees: e.target.value })}
            />
          </div>
          <textarea
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Detailed product description (min 10 characters)"
            className="w-full rounded-lg border border-slate-300 p-3 text-sm"
          />
          <p className="text-xs text-slate-500">
            New products start with 0 available inventory. Submit a Stock Shipment to replenish warehouse stock.
          </p>
          <Button
            className="w-full"
            loading={createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            Create Product
          </Button>
        </div>
      </Dialog>

      {/* Edit Product Dialog */}
      <Dialog
        open={!!editingProduct}
        onClose={() => setEditingProduct(null)}
        title="Edit Product"
      >
        {editingProduct && (
          <div className="space-y-3">
            <Input
              label="Product Name"
              value={editingProduct.name}
              onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
            />
            <Input
              label="Brand"
              value={editingProduct.brand ?? ""}
              onChange={(e) => setEditingProduct({ ...editingProduct, brand: e.target.value })}
            />
            <textarea
              rows={3}
              value={editingProduct.description}
              onChange={(e) =>
                setEditingProduct({ ...editingProduct, description: e.target.value })
              }
              className="w-full rounded-lg border border-slate-300 p-3 text-sm"
            />
            <Button
              className="w-full"
              loading={editMutation.isPending}
              onClick={() => editMutation.mutate()}
            >
              Save Changes
            </Button>
          </div>
        )}
      </Dialog>

      {/* Variants Dialog */}
      <Dialog
        open={!!variantModalProduct}
        onClose={() => setVariantModalProductId(null)}
        title={`Variants — ${variantModalProduct?.name ?? ""}`}
      >
        {variantModalProduct && (
          <div className="space-y-4">
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {variantModalProduct.variants.map((v) => (
                <div
                  key={v.id}
                  className="flex justify-between items-center text-xs p-2.5 rounded-lg bg-slate-50 border border-slate-200"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {v.title} ({v.sku})
                    </p>
                    <p className="text-slate-500">
                      {[v.size, v.color].filter(Boolean).join(" · ") || "Standard"}
                    </p>
                  </div>
                  <span className="font-bold text-slate-900">{formatINR(v.pricePaise)}</span>
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <p className="text-xs font-semibold uppercase text-slate-500">Add Variant</p>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  label="SKU"
                  value={newVariant.sku}
                  onChange={(e) => setNewVariant({ ...newVariant, sku: e.target.value })}
                />
                <Input
                  label="Title"
                  value={newVariant.title}
                  onChange={(e) => setNewVariant({ ...newVariant, title: e.target.value })}
                />
                <Input
                  label="Size (optional)"
                  value={newVariant.size}
                  onChange={(e) => setNewVariant({ ...newVariant, size: e.target.value })}
                />
                <Input
                  label="Price (INR)"
                  type="number"
                  value={newVariant.priceRupees}
                  onChange={(e) => setNewVariant({ ...newVariant, priceRupees: e.target.value })}
                />
              </div>
              <Button
                size="sm"
                className="w-full"
                loading={addVariantMutation.isPending}
                onClick={() => addVariantMutation.mutate()}
              >
                Add Variant
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Images Dialog */}
      <Dialog
        open={!!imageModalProduct}
        onClose={() => setImageModalProductId(null)}
        title={`Product Images — ${imageModalProduct?.name ?? ""}`}
      >
        {imageModalProduct && (
          <div className="space-y-4">
            {imageModalProduct.images.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
                <ImageOff className="h-6 w-6 text-slate-400" />
                <p>No images yet. Upload a product photo below.</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {imageModalProduct.images.map((img) => {
                  const isDeleting =
                    deleteImageMutation.isPending &&
                    deleteImageMutation.variables?.imageId === img.id;
                  return (
                    <div
                      key={img.id}
                      className={`rounded-xl border border-slate-200 p-2 space-y-2 transition-opacity ${
                        isDeleting ? "opacity-55" : ""
                      }`}
                    >
                      <img
                        src={resolveImageUrl(img.publicUrl) ?? ""}
                        alt={imageModalProduct.name}
                        className="h-28 w-full object-cover rounded-lg bg-slate-100"
                      />
                      <div className="flex justify-between items-center text-xs">
                        <button
                          type="button"
                          disabled={isDeleting || setCoverMutation.isPending}
                          onClick={() =>
                            setCoverMutation.mutate({
                              productId: imageModalProduct.id,
                              imageIds: imageModalProduct.images.map((i) => i.id),
                              coverImageId: img.id,
                            })
                          }
                          className={`inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                            img.isCover
                              ? "text-amber-600 font-semibold"
                              : "text-slate-600 hover:text-indigo-600"
                          }`}
                        >
                          <Star className="h-3.5 w-3.5" /> {img.isCover ? "Cover" : "Set Cover"}
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          aria-label="Delete image"
                          onClick={() =>
                            deleteImageMutation.mutate({
                              productId: imageModalProduct.id,
                              imageId: img.id,
                            })
                          }
                          className="text-rose-600 hover:text-rose-700 p-1 rounded hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                        >
                          {isDeleting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <label
              className={`flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-4 text-sm font-medium text-slate-700 hover:border-indigo-400 cursor-pointer ${
                uploadMutation.isPending ? "opacity-60 pointer-events-none" : ""
              }`}
            >
              {uploadMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                  Uploading image...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  Upload JPEG, PNG, or WebP Image
                </>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploadMutation.isPending}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    uploadMutation.mutate({ productId: imageModalProduct.id, file });
                    e.target.value = "";
                  }
                }}
              />
            </label>
          </div>
        )}
      </Dialog>
    </PortalShell>
  );
}
