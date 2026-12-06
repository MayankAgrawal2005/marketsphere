"use client";

import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Lock,
  Unlock,
  SlidersHorizontal,
  History,
  Search,
} from "lucide-react";
import { formatISTDateTime } from "@marketsphere/shared";
import { apiPaginated } from "@/lib/api";
import { PortalShell, WAREHOUSE_NAV } from "@/components/ui/PortalShell";
import { Badge, humanizeStatus } from "@/components/ui/Badge";
import { DataTable } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { PageTransition } from "@/components/ui/Motion";

interface MovementRow {
  id: string;
  movementType: string;
  quantityDelta: number;
  reason: string;
  createdAt: string;
  warehouse: { code: string };
  variant: { sku: string; product: { name: string } };
  actor?: { fullName: string } | null;
}

function movementMeta(type: string) {
  switch (type) {
    case "INBOUND_RECEIPT":
    case "RETURN_RESTOCK":
      return { icon: ArrowDownLeft, tone: "success" as const };
    case "RESERVE":
      return { icon: Lock, tone: "warning" as const };
    case "RELEASE":
      return { icon: Unlock, tone: "info" as const };
    case "FULFILL":
    case "COMMIT":
    case "DAMAGED":
      return { icon: ArrowUpRight, tone: "danger" as const };
    default:
      return { icon: SlidersHorizontal, tone: "neutral" as const };
  }
}

export default function WarehouseMovementsPage() {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["inventory", "movements"],
    queryFn: () => apiPaginated<MovementRow>("/inventory/movements?limit=50"),
  });

  const rows = useMemo(() => {
    return (data?.items ?? []).filter((m) => {
      if (typeFilter && m.movementType !== typeFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          m.variant.product.name.toLowerCase().includes(q) ||
          m.variant.sku.toLowerCase().includes(q) ||
          m.reason.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data, search, typeFilter]);

  return (
    <PortalShell
      title="Stock Movement History"
      subtitle="Audit trail of available inventory changes, reservations, and warehouse receipts"
      allowedRoles={["WAREHOUSE_OPERATOR", "MARKETPLACE_ADMIN"]}
      navItems={WAREHOUSE_NAV}
    >
      <PageTransition className="space-y-5">
        <div className="ms-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by product, SKU, or reason..."
              className="w-full h-10 pl-10 pr-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-[14.5px] text-[#101828]"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by movement type"
            className="h-10 rounded-[10px] border border-[#E2E8F0] bg-white px-3.5 text-[14px] text-[#101828]"
          >
            <option value="">All Movement Types</option>
            <option value="INBOUND_RECEIPT">Inbound Receipt</option>
            <option value="RESERVE">Checkout Reserve</option>
            <option value="RELEASE">Reservation Release</option>
            <option value="COMMIT">Order Commit</option>
            <option value="FULFILL">Order Shipped</option>
            <option value="RETURN_RESTOCK">Return Restock</option>
            <option value="ADJUSTMENT">Manual Adjustment</option>
          </select>
        </div>

        {isLoading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={History}
            title="No stock movements recorded"
            description="Inventory receipts, order reservations, and adjustments will appear here."
          />
        ) : (
          <DataTable
            headers={[
              { label: "Timestamp (IST)" },
              { label: "Product & SKU" },
              { label: "Warehouse" },
              { label: "Movement Type" },
              { label: "Available Qty Change", align: "right" },
              { label: "Reference / Reason" },
            ]}
          >
            {rows.map((m) => {
              const meta = movementMeta(m.movementType);
              const Icon = meta.icon;
              return (
                <tr key={m.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="px-4 py-3.5 text-[13px] text-[#64748B] whitespace-nowrap ms-num">
                    {formatISTDateTime(m.createdAt)}
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="font-semibold text-[#101828]">{m.variant.product.name}</p>
                    <p className="text-[12.5px] text-[#64748B] ms-num">{m.variant.sku}</p>
                  </td>
                  <td className="px-4 py-3.5 font-medium text-[#344054]">{m.warehouse.code}</td>
                  <td className="px-4 py-3.5">
                    <Badge tone={meta.tone}>
                      <Icon className="h-3 w-3" />
                      {humanizeStatus(m.movementType)}
                    </Badge>
                  </td>
                  <td
                    className={`px-4 py-3.5 text-right font-bold ms-num ${
                      m.quantityDelta > 0
                        ? "text-[#059669]"
                        : m.quantityDelta < 0
                        ? "text-[#DC2626]"
                        : "text-[#64748B]"
                    }`}
                  >
                    {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                  </td>
                  <td className="px-4 py-3.5 text-[13.5px] text-[#64748B]">{m.reason}</td>
                </tr>
              );
            })}
          </DataTable>
        )}
      </PageTransition>
    </PortalShell>
  );
}
