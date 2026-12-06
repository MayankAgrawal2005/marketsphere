"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Store } from "lucide-react";
import { apiPaginated, apiRequest } from "@/lib/api";
import { PortalShell, ADMIN_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { DataTable } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { PageTransition } from "@/components/ui/Motion";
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
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [confirmAction, setConfirmAction] = useState<{
    seller: AdminSeller;
    status: "APPROVED" | "REJECTED" | "SUSPENDED";
  } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "sellers"],
    queryFn: () => apiPaginated<AdminSeller>("/sellers/admin/list?limit=50"),
  });

  const statusMutation = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: "APPROVED" | "REJECTED" | "SUSPENDED";
    }) =>
      apiRequest(`/sellers/admin/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      setConfirmAction(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "sellers"] });
      toast("Seller status updated.", "success");
    },
  });

  const sellers = useMemo(() => {
    return (data?.items ?? []).filter((s) => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          s.storeName.toLowerCase().includes(q) ||
          s.user.fullName.toLowerCase().includes(q) ||
          s.contactEmail.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data, search, statusFilter]);

  return (
    <PortalShell
      title="Sellers & Applications"
      subtitle="Review vendor applications, approve stores, and manage seller standing"
      allowedRoles={["MARKETPLACE_ADMIN"]}
      navItems={ADMIN_NAV}
    >
      <PageTransition className="space-y-5">
        <div className="ms-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by store name, owner, or email..."
              className="w-full h-10 pl-10 pr-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-[14.5px] text-[#101828]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter sellers by status"
            className="h-10 rounded-[10px] border border-[#E2E8F0] bg-white px-3.5 text-[14px] text-[#101828]"
          >
            <option value="">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </div>

        {isLoading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : sellers.length === 0 ? (
          <EmptyState
            icon={Store}
            title="No sellers found"
            description="Seller applications and approved stores matching your filters will appear here."
          />
        ) : (
          <DataTable
            headers={[
              { label: "Store Name" },
              { label: "Owner" },
              { label: "Contact Email" },
              { label: "Status" },
              { label: "Actions", align: "right" },
            ]}
          >
            {sellers.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                <td className="px-4 py-3.5 font-semibold text-[#101828]">{s.storeName}</td>
                <td className="px-4 py-3.5 text-[#344054]">{s.user.fullName}</td>
                <td className="px-4 py-3.5 text-[#64748B]">{s.contactEmail}</td>
                <td className="px-4 py-3.5">
                  <Badge status={s.status}>{s.status}</Badge>
                </td>
                <td className="px-4 py-3.5 text-right">
                  <div className="inline-flex items-center gap-2">
                    {s.status !== "APPROVED" && (
                      <Button
                        size="sm"
                        onClick={() => statusMutation.mutate({ id: s.id, status: "APPROVED" })}
                      >
                        {s.status === "SUSPENDED" ? "Reactivate" : "Approve"}
                      </Button>
                    )}
                    {s.status === "PENDING" && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => setConfirmAction({ seller: s, status: "REJECTED" })}
                      >
                        Reject
                      </Button>
                    )}
                    {s.status === "APPROVED" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirmAction({ seller: s, status: "SUSPENDED" })}
                      >
                        Suspend
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </PageTransition>

      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          if (confirmAction) {
            statusMutation.mutate({
              id: confirmAction.seller.id,
              status: confirmAction.status,
            });
          }
        }}
        title={
          confirmAction?.status === "SUSPENDED"
            ? `Suspend ${confirmAction.seller.storeName}?`
            : `Reject ${confirmAction?.seller.storeName}?`
        }
        description={
          confirmAction?.status === "SUSPENDED"
            ? "Suspending this store will prevent new orders while preserving historical records."
            : "This will mark the seller application as rejected."
        }
        confirmLabel={confirmAction?.status === "SUSPENDED" ? "Suspend Store" : "Reject Application"}
        variant="danger"
        loading={statusMutation.isPending}
      />
    </PortalShell>
  );
}
