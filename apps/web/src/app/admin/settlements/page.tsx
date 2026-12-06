"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatINR, formatISTDateTime } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, ADMIN_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export default function AdminSettlementsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data } = useQuery({
    queryKey: ["admin", "settlements"],
    queryFn: () =>
      apiRequest<{
        batches: {
          id: string;
          batchNumber: string;
          status: string;
          totalPaise: number;
          isSimulated: boolean;
          createdAt: string;
        }[];
        eligibleEntries: { id: string; netProceedsPaise: number; seller: { storeName: string } }[];
      }>("/settlements/admin/batches"),
  });

  const processMutation = useMutation({
    mutationFn: () => apiRequest("/settlements/admin/batches/process", { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "settlements"] });
      toast("Simulated settlement batch processed.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "No eligible entries.", "error"),
  });

  return (
    <PortalShell title="Commissions & Settlements" allowedRoles={["MARKETPLACE_ADMIN"]} navItems={ADMIN_NAV}>
      <div className="space-y-6">
        <div className="rounded-2xl bg-white p-6 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-bold text-slate-900">
              Eligible Pending Entries: {data?.eligibleEntries.length ?? 0}
            </h2>
            <p className="text-xs text-slate-500">
              Simulated educational settlement batches only — no real bank payouts are executed.
            </p>
          </div>
          <Button
            loading={processMutation.isPending}
            disabled={(data?.eligibleEntries.length ?? 0) === 0}
            onClick={() => processMutation.mutate()}
          >
            Process Simulated Settlement Batch
          </Button>
        </div>

        <div className="space-y-3">
          <h3 className="font-bold text-slate-900">Settlement History</h3>
          {(data?.batches ?? []).map((b) => (
            <div key={b.id} className="rounded-2xl bg-white p-4 border border-slate-200 flex items-center justify-between">
              <div>
                <p className="font-bold text-slate-900">{b.batchNumber}</p>
                <p className="text-xs text-slate-500">{formatISTDateTime(b.createdAt)}</p>
              </div>
              <div className="flex items-center gap-3">
                <Badge status={b.status}>{b.isSimulated ? "SIMULATED" : b.status}</Badge>
                <span className="font-bold text-slate-900">{formatINR(b.totalPaise)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </PortalShell>
  );
}
