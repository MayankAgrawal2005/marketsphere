"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest, resolveImageUrl } from "@/lib/api";
import { PortalShell, ADMIN_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export default function AdminProductsModerationPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data } = useQuery({
    queryKey: ["admin", "products"],
    queryFn: () =>
      apiRequest<{
        products: {
          id: string;
          name: string;
          status: string;
          seller: { storeName: string };
          category: { name: string };
          images: { publicUrl: string }[];
        }[];
      }>("/catalog/admin/products"),
  });

  const moderateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "ACTIVE" | "SUSPENDED" }) =>
      apiRequest(`/catalog/admin/products/${id}/moderate`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          reason: status === "SUSPENDED" ? "Moderated by marketplace admin" : "Approved by admin",
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "products"] });
      toast("Product moderation updated.", "success");
    },
  });

  return (
    <PortalShell title="Product Moderation" allowedRoles={["MARKETPLACE_ADMIN"]} navItems={ADMIN_NAV}>
      <div className="space-y-3">
        {(data?.products ?? []).map((p) => (
          <div key={p.id} className="rounded-2xl bg-white p-4 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-lg bg-slate-100 overflow-hidden shrink-0">
                {p.images[0] && (
                  <img
                    src={resolveImageUrl(p.images[0].publicUrl) ?? ""}
                    alt={p.name}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              <div>
                <p className="font-bold text-slate-900">{p.name}</p>
                <p className="text-xs text-slate-500">
                  {p.seller.storeName} · {p.category.name}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge status={p.status}>{p.status}</Badge>
              {p.status !== "SUSPENDED" ? (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => moderateMutation.mutate({ id: p.id, status: "SUSPENDED" })}
                >
                  Suspend
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => moderateMutation.mutate({ id: p.id, status: "ACTIVE" })}
                >
                  Restore
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </PortalShell>
  );
}
