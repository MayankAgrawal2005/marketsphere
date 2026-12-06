"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { PortalShell, ADMIN_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

export default function AdminCategoriesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");

  const { data } = useQuery({
    queryKey: ["admin", "categories"],
    queryFn: () =>
      apiRequest<{
        categories: { id: string; name: string; slug: string; isActive: boolean; _count?: { products: number } }[];
      }>("/categories?all=true"),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest("/categories", {
        method: "POST",
        body: JSON.stringify({ name, slug }),
      }),
    onSuccess: () => {
      setShowCreate(false);
      setName("");
      setSlug("");
      void queryClient.invalidateQueries({ queryKey: ["admin", "categories"] });
      toast("Category created.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not create category.", "error"),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiRequest(`/categories/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["admin", "categories"] }),
  });

  return (
    <PortalShell title="Categories" allowedRoles={["MARKETPLACE_ADMIN"]} navItems={ADMIN_NAV}>
      <div className="space-y-4">
        <div className="flex justify-end">
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" /> Add Category
          </Button>
        </div>

        <div className="space-y-2">
          {(data?.categories ?? []).map((c) => (
            <div key={c.id} className="rounded-2xl bg-white p-4 border border-slate-200 flex items-center justify-between">
              <div>
                <p className="font-bold text-slate-900">{c.name}</p>
                <p className="text-xs text-slate-500">
                  Slug: {c.slug} · {c._count?.products ?? 0} active products
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge status={c.isActive ? "ACTIVE" : "INACTIVE"}>
                  {c.isActive ? "Active" : "Inactive"}
                </Badge>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => toggleMutation.mutate({ id: c.id, isActive: !c.isActive })}
                >
                  {c.isActive ? "Deactivate" : "Activate"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <Dialog open={showCreate} onClose={() => setShowCreate(false)} title="Add Category">
        <div className="space-y-3">
          <Input
            label="Category Name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
            }}
          />
          <Input label="Slug" value={slug} onChange={(e) => setSlug(e.target.value)} />
          <Button className="w-full" loading={createMutation.isPending} onClick={() => createMutation.mutate()}>
            Create Category
          </Button>
        </div>
      </Dialog>
    </PortalShell>
  );
}
