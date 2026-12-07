"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Mail, KeyRound, Ban, UserCog } from "lucide-react";
import { apiPaginated, apiRequest } from "@/lib/api";
import { PortalShell, ADMIN_NAV } from "@/components/ui/PortalShell";
import { Badge, humanizeStatus } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input, Select } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageTransition } from "@/components/ui/Motion";
import { useToast } from "@/components/ui/Toast";

interface StaffUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  activationPending?: boolean;
  invitationStatus?: "ACTIVE" | "PENDING_ACTIVATION" | "INVITATION_EXPIRED" | "DEACTIVATED";
  warehouseAssignments: { warehouse: { id: string; code: string; name: string } }[];
}

function statusBadgeProps(status: StaffUser["invitationStatus"], isActive: boolean) {
  switch (status) {
    case "PENDING_ACTIVATION":
      return { tone: "warning" as const, label: "Pending activation" };
    case "INVITATION_EXPIRED":
      return { tone: "danger" as const, label: "Invitation expired" };
    case "DEACTIVATED":
      return { tone: "danger" as const, label: "Deactivated" };
    case "ACTIVE":
      return { tone: "success" as const, label: "Active" };
    default:
      return isActive
        ? { tone: "success" as const, label: "Active" }
        : { tone: "danger" as const, label: "Deactivated" };
  }
}

export default function AdminStaffPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    role: "WAREHOUSE_OPERATOR" as "WAREHOUSE_OPERATOR" | "SUPPORT_AGENT" | "MARKETPLACE_ADMIN",
    warehouseId: "",
  });

  const { data: whData } = useQuery({
    queryKey: ["admin", "warehouses"],
    queryFn: () =>
      apiRequest<{ warehouses: { id: string; code: string; name: string }[] }>("/warehouses"),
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
      apiRequest<{ user: StaffUser; emailStatus: string }>("/users/staff", {
        method: "POST",
        body: JSON.stringify({
          fullName: form.fullName,
          email: form.email,
          role: form.role,
          warehouseIds:
            form.role === "WAREHOUSE_OPERATOR"
              ? [form.warehouseId || whData?.warehouses[0]?.id].filter(Boolean)
              : undefined,
        }),
      }),
    onSuccess: (res) => {
      setShowCreate(false);
      setForm({ fullName: "", email: "", role: "WAREHOUSE_OPERATOR", warehouseId: "" });
      void queryClient.invalidateQueries({ queryKey: ["admin", "staff"] });
      if (res.emailStatus === "FAILED") {
        toast("Staff account created, but email delivery failed. Please resend invitation.", "error");
      } else {
        toast("Staff account created. Activation invitation sent.", "success");
      }
    },
    onError: (err) =>
      toast(err instanceof Error ? err.message : "Could not create staff account.", "error"),
  });

  const resendMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ emailStatus: string }>(`/users/staff/${id}/resend-invitation`, {
        method: "POST",
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "staff"] });
      if (res.emailStatus === "FAILED") {
        toast("Invitation refreshed, but Brevo email delivery failed.", "error");
      } else {
        toast("Invitation sent.", "success");
      }
    },
    onError: (err) =>
      toast(err instanceof Error ? err.message : "Could not resend invitation.", "error"),
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/users/staff/${id}/revoke-invitation`, { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "staff"] });
      toast("Pending invitation revoked.", "info");
    },
  });

  const recoveryMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ sent: boolean; emailStatus: string }>(`/users/staff/${id}/send-recovery`, {
        method: "POST",
      }),
    onSuccess: (res) => {
      if (res.emailStatus === "FAILED") {
        toast("Could not deliver password setup email via Brevo.", "error");
      } else {
        toast("Password setup / recovery email sent.", "success");
      }
    },
    onError: (err) =>
      toast(err instanceof Error ? err.message : "Could not send recovery email.", "error"),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiRequest(`/users/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "staff"] });
      toast("Staff status updated.", "info");
    },
  });

  const staff = [...(whUsers?.items ?? []), ...(supUsers?.items ?? [])];

  return (
    <PortalShell
      title="Staff Management"
      subtitle="Invite warehouse operators and support agents with secure self-activation links"
      allowedRoles={["MARKETPLACE_ADMIN"]}
      navItems={ADMIN_NAV}
    >
      <PageTransition className="space-y-5">
        <div className="ms-card p-4 flex flex-wrap justify-between items-center gap-3">
          <p className="text-[14.5px] text-[#64748B]">
            Staff members receive a 24-hour activation link to set their own password.
          </p>
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" /> Invite Staff Member
          </Button>
        </div>

        {staff.length === 0 ? (
          <EmptyState
            icon={UserCog}
            title="No staff accounts yet"
            description="Invite warehouse operators or support agents to collaborate on operations."
          />
        ) : (
          <div className="space-y-3">
            {staff.map((u) => {
              const badge = statusBadgeProps(u.invitationStatus, u.isActive);
              const isPendingInvite =
                u.invitationStatus === "PENDING_ACTIVATION" ||
                u.invitationStatus === "INVITATION_EXPIRED";

              return (
                <div
                  key={u.id}
                  className="ms-card p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <p className="font-heading text-[16px] font-bold text-[#101828]">{u.fullName}</p>
                    <p className="text-[13.5px] text-[#64748B]">
                      {u.email} · {humanizeStatus(u.role)}
                      {u.warehouseAssignments.length > 0 &&
                        ` · Assigned: ${u.warehouseAssignments
                          .map((w) => w.warehouse.code)
                          .join(", ")}`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={badge.tone}>{badge.label}</Badge>

                    {isPendingInvite ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          loading={
                            resendMutation.isPending && resendMutation.variables === u.id
                          }
                          onClick={() => resendMutation.mutate(u.id)}
                        >
                          <Mail className="h-3.5 w-3.5" /> Resend Invitation
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          loading={
                            revokeMutation.isPending && revokeMutation.variables === u.id
                          }
                          onClick={() => revokeMutation.mutate(u.id)}
                        >
                          <Ban className="h-3.5 w-3.5" /> Revoke
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          loading={
                            recoveryMutation.isPending && recoveryMutation.variables === u.id
                          }
                          onClick={() => recoveryMutation.mutate(u.id)}
                        >
                          <KeyRound className="h-3.5 w-3.5" /> Send Password Setup
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            toggleMutation.mutate({ id: u.id, isActive: !u.isActive })
                          }
                        >
                          {u.isActive ? "Deactivate" : "Activate"}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </PageTransition>

      <Dialog
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Invite Staff Member"
        subtitle="Send a secure account activation link (no temporary passwords)"
      >
        <div className="space-y-4">
          <Input
            label="Full Name"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            placeholder="e.g., Priya Nair"
          />
          <Input
            label="Email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="priya@example.com"
          />
          <Select
            label="Role"
            value={form.role}
            onChange={(e) =>
              setForm({
                ...form,
                role: e.target.value as
                  | "WAREHOUSE_OPERATOR"
                  | "SUPPORT_AGENT"
                  | "MARKETPLACE_ADMIN",
              })
            }
          >
            <option value="WAREHOUSE_OPERATOR">Warehouse Operator</option>
            <option value="SUPPORT_AGENT">Support Agent</option>
            <option value="MARKETPLACE_ADMIN">Marketplace Admin</option>
          </Select>

          {form.role === "WAREHOUSE_OPERATOR" && (
            <Select
              label="Assigned Warehouse"
              value={form.warehouseId || whData?.warehouses[0]?.id || ""}
              onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}
            >
              {(whData?.warehouses ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.code})
                </option>
              ))}
            </Select>
          )}

          <Button
            className="w-full"
            size="lg"
            disabled={!form.fullName.trim() || !form.email.trim() || createMutation.isPending}
            loading={createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            Create Account &amp; Send Invitation
          </Button>
        </div>
      </Dialog>
    </PortalShell>
  );
}
