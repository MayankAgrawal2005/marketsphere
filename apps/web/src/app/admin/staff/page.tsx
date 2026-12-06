"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { apiPaginated, apiRequest } from "@/lib/api";
import { PortalShell, ADMIN_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

interface StaffUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  warehouseAssignments: { warehouse: { id: string; code: string; name: string } }[];
}

export default function AdminStaffPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    password: "",
    role: "WAREHOUSE_OPERATOR" as "WAREHOUSE_OPERATOR" | "SUPPORT_AGENT" | "MARKETPLACE_ADMIN",
    warehouseId: "",
  });

  const { data: whData } = useQuery({
    queryKey: ["admin", "warehouses"],
    queryFn: () => apiRequest<{ warehouses: { id: string; code: string; name: string }[] }>("/warehouses"),
  });

  const { data: whUsers } = useQuery({
    queryKey: ["admin", "staff", "WAREHOUSE_OPERATOR"],
    queryFn: () => apiPaginated<StaffUser>("/users?role=WAREHOUSE_OPERATOR&limit=50"),
  });
  const { data: supUsers } = useQuery({
    queryKey: ["admin", "staff", "SUPPORT_AGENT"],
    queryFn: () => apiPaginated<StaffUser>("/users?role=SUPPORT_AGENT&limit=50"),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest("/users/staff", {
        method: "POST",
        body: JSON.stringify({
          fullName: form.fullName,
          email: form.email,
          password: form.password,
          role: form.role,
          warehouseIds:
            form.role === "WAREHOUSE_OPERATOR"
              ? [form.warehouseId || whData?.warehouses[0]?.id].filter(Boolean)
              : undefined,
        }),
      }),
    onSuccess: () => {
      setShowCreate(false);
      setForm({ fullName: "", email: "", password: "", role: "WAREHOUSE_OPERATOR", warehouseId: "" });
      void queryClient.invalidateQueries({ queryKey: ["admin", "staff"] });
      toast("Staff account created and activation email queued.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not create staff.", "error"),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiRequest(`/users/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["admin", "staff"] }),
  });

  const staff = [...(whUsers?.items ?? []), ...(supUsers?.items ?? [])];

  return (
    <PortalShell title="Staff Management" allowedRoles={["MARKETPLACE_ADMIN"]} navItems={ADMIN_NAV}>
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <p className="text-sm text-slate-600">Create and manage warehouse operators and support agents.</p>
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" /> Create Staff Account
          </Button>
        </div>

        <div className="space-y-3">
          {staff.map((u) => (
            <div key={u.id} className="rounded-2xl bg-white p-4 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-bold text-slate-900">{u.fullName}</p>
                <p className="text-xs text-slate-500">
                  {u.email} · {u.role.replaceAll("_", " ")}
                  {u.warehouseAssignments.length > 0 &&
                    ` · Assigned: ${u.warehouseAssignments.map((w) => w.warehouse.code).join(", ")}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge status={u.isActive ? "ACTIVE" : "SUSPENDED"}>
                  {u.isActive ? "Active" : "Inactive"}
                </Badge>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => toggleMutation.mutate({ id: u.id, isActive: !u.isActive })}
                >
                  {u.isActive ? "Deactivate" : "Activate"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <Dialog open={showCreate} onClose={() => setShowCreate(false)} title="Create Staff Account">
        <div className="space-y-3">
          <Input
            label="Full Name"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
          />
          <Input
            label="Email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <Input
            label="Temporary Password"
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Role</label>
            <select
              value={form.role}
              onChange={(e) =>
                setForm({
                  ...form,
                  role: e.target.value as "WAREHOUSE_OPERATOR" | "SUPPORT_AGENT" | "MARKETPLACE_ADMIN",
                })
              }
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
            >
              <option value="WAREHOUSE_OPERATOR">Warehouse Operator</option>
              <option value="SUPPORT_AGENT">Support Agent</option>
              <option value="MARKETPLACE_ADMIN">Marketplace Admin</option>
            </select>
          </div>
          {form.role === "WAREHOUSE_OPERATOR" && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Assigned Warehouse</label>
              <select
                value={form.warehouseId || whData?.warehouses[0]?.id || ""}
                onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
              >
                {(whData?.warehouses ?? []).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.code})
                  </option>
                ))}
              </select>
            </div>
          )}
          <Button className="w-full" loading={createMutation.isPending} onClick={() => createMutation.mutate()}>
            Create Staff Account
          </Button>
        </div>
      </Dialog>
    </PortalShell>
  );
}
