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

export default function AdminWarehousesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ code: "", name: "", city: "", state: "", address: "" });

  const { data } = useQuery({
    queryKey: ["admin", "warehouses"],
    queryFn: () =>
      apiRequest<{
        warehouses: {
          id: string;
          code: string;
          name: string;
          city: string;
          state: string;
          isActive: boolean;
          _count?: { operatorAssignments: number; inventoryBalances: number };
        }[];
      }>("/warehouses"),
  });

  const createMutation = useMutation({
    mutationFn: () => apiRequest("/warehouses", { method: "POST", body: JSON.stringify(form) }),
    onSuccess: () => {
      setShowCreate(false);
      setForm({ code: "", name: "", city: "", state: "", address: "" });
      void queryClient.invalidateQueries({ queryKey: ["admin", "warehouses"] });
      toast("Warehouse created.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not create warehouse.", "error"),
  });

  return (
    <PortalShell title="Warehouses" allowedRoles={["MARKETPLACE_ADMIN"]} navItems={ADMIN_NAV}>
      <div className="space-y-4">
        <div className="flex justify-end">
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" /> Add Warehouse
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(data?.warehouses ?? []).map((w) => (
            <div key={w.id} className="rounded-2xl bg-white p-5 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900">
                  {w.name} ({w.code})
                </h2>
                <Badge status={w.isActive ? "ACTIVE" : "INACTIVE"}>
                  {w.isActive ? "Active" : "Inactive"}
                </Badge>
              </div>
              <p className="text-xs text-slate-600">
                {w.city}, {w.state}
              </p>
              <p className="text-xs text-slate-500">
                {w._count?.operatorAssignments ?? 0} assigned operators · {w._count?.inventoryBalances ?? 0} SKU balances
              </p>
            </div>
          ))}
        </div>
      </div>

      <Dialog open={showCreate} onClose={() => setShowCreate(false)} title="Add Warehouse">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Code (e.g. WH-MUM)"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            />
            <Input
              label="Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Input
              label="City"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
            <Input
              label="State"
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
            />
          </div>
          <Input
            label="Address"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
          <Button className="w-full" loading={createMutation.isPending} onClick={() => createMutation.mutate()}>
            Create Warehouse
          </Button>
        </div>
      </Dialog>
    </PortalShell>
  );
}
