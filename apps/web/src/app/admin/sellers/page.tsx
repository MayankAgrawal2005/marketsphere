"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiPaginated, apiRequest } from "@/lib/api";
import { PortalShell, ADMIN_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

interface AdminSeller {
  id: string;
  storeName: string;
  contactEmail: string;
  status: string;
  user: { fullName: string };
}

export default function AdminSellersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data } = useQuery({
    queryKey: ["admin", "sellers"],
    queryFn: () => apiPaginated<AdminSeller>("/sellers/admin/list?limit=50"),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "APPROVED" | "REJECTED" | "SUSPENDED" }) =>
      apiRequest(`/sellers/admin/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "sellers"] });
      toast("Seller status updated.", "success");
    },
  });

  return (
    <PortalShell title="Sellers & Applications" allowedRoles={["MARKETPLACE_ADMIN"]} navItems={ADMIN_NAV}>
      <div className="space-y-3">
        {(data?.items ?? []).map((s) => (
          <div key={s.id} className="rounded-2xl bg-white p-5 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-bold text-slate-900">{s.storeName}</p>
              <p className="text-xs text-slate-500">
                {s.user.fullName} · {s.contactEmail}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge status={s.status}>{s.status}</Badge>
              {s.status !== "APPROVED" && (
                <Button size="sm" onClick={() => statusMutation.mutate({ id: s.id, status: "APPROVED" })}>
                  Approve
                </Button>
              )}
              {s.status === "PENDING" && (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => statusMutation.mutate({ id: s.id, status: "REJECTED" })}
                >
                  Reject
                </Button>
              )}
              {s.status === "APPROVED" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => statusMutation.mutate({ id: s.id, status: "SUSPENDED" })}
                >
                  Suspend
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </PortalShell>
  );
}
