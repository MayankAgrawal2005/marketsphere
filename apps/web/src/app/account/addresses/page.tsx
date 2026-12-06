"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { PortalShell, ACCOUNT_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

interface Address {
  id: string;
  fullName: string;
  phone: string;
  line1: string;
  city: string;
  state: string;
  postalCode: string;
  isDefault: boolean;
}

export default function CustomerAddressesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    line1: "",
    city: "",
    state: "",
    postalCode: "",
  });

  const { data } = useQuery({
    queryKey: ["addresses"],
    queryFn: () => apiRequest<{ addresses: Address[] }>("/users/me/addresses"),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest("/users/me/addresses", {
        method: "POST",
        body: JSON.stringify({ ...form, isDefault: (data?.addresses.length ?? 0) === 0 }),
      }),
    onSuccess: () => {
      setForm({ fullName: "", phone: "", line1: "", city: "", state: "", postalCode: "" });
      void queryClient.invalidateQueries({ queryKey: ["addresses"] });
      toast("Address saved.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not save address.", "error"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/users/me/addresses/${id}`, { method: "DELETE" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["addresses"] }),
  });

  return (
    <PortalShell title="Saved Addresses" allowedRoles={["CUSTOMER"]} navItems={ACCOUNT_NAV}>
      <div className="space-y-6">
        <div className="rounded-2xl bg-white p-6 border border-slate-200 space-y-3">
          <h2 className="font-bold text-slate-900">Add New Address</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Full Name"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
            <Input
              label="Phone"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <div className="sm:col-span-2">
              <Input
                label="Address Line 1"
                value={form.line1}
                onChange={(e) => setForm({ ...form, line1: e.target.value })}
              />
            </div>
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
            <Input
              label="PIN Code"
              value={form.postalCode}
              onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
            />
          </div>
          <Button loading={createMutation.isPending} onClick={() => createMutation.mutate()}>
            Save Address
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(data?.addresses ?? []).map((a) => (
            <div key={a.id} className="rounded-2xl bg-white p-5 border border-slate-200 flex justify-between items-start">
              <div className="text-sm space-y-1">
                <div className="flex items-center gap-2">
                  <p className="font-bold text-slate-900">{a.fullName}</p>
                  {a.isDefault && <Badge tone="info">Default</Badge>}
                </div>
                <p className="text-slate-600">{a.line1}</p>
                <p className="text-slate-600">
                  {a.city}, {a.state} - {a.postalCode}
                </p>
                <p className="text-xs text-slate-500">Phone: {a.phone}</p>
              </div>
              <button
                type="button"
                onClick={() => deleteMutation.mutate(a.id)}
                className="text-rose-600 hover:text-rose-700 p-1"
                title="Delete address"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </PortalShell>
  );
}
