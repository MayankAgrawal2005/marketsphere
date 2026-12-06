"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { formatISTDateTime } from "@marketsphere/shared";
import { apiPaginated } from "@/lib/api";
import { PortalShell, ADMIN_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorRole?: string | null;
  createdAt: string;
  actor?: { fullName: string; email: string } | null;
}

export default function AdminAuditPage() {
  const { data } = useQuery({
    queryKey: ["admin", "audit"],
    queryFn: () => apiPaginated<AuditRow>("/audit?limit=50"),
  });

  return (
    <PortalShell title="Audit History" allowedRoles={["MARKETPLACE_ADMIN"]} navItems={ADMIN_NAV}>
      <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Timestamp (IST)</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Entity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(data?.items ?? []).map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3 text-xs text-slate-500">{formatISTDateTime(a.createdAt)}</td>
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-900">{a.actor?.fullName ?? "System"}</p>
                  <p className="text-xs text-slate-500">{a.actorRole ?? "SYSTEM"}</p>
                </td>
                <td className="px-4 py-3">
                  <Badge tone="neutral">{a.action}</Badge>
                </td>
                <td className="px-4 py-3 text-xs font-mono text-slate-600">
                  {a.entityType}:{a.entityId.slice(-8)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PortalShell>
  );
}
