"use client";

import React, { useState, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { PortalShell, ACCOUNT_NAV } from "@/components/ui/PortalShell";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

export default function CustomerProfilePage() {
  const { user, refetchUser } = useAuth();
  const { toast } = useToast();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setPhone(user.phone ?? "");
    }
  }, [user]);

  const profileMutation = useMutation({
    mutationFn: () =>
      apiRequest("/users/me", {
        method: "PATCH",
        body: JSON.stringify({ fullName, phone: phone || undefined }),
      }),
    onSuccess: async () => {
      await refetchUser();
      toast("Profile updated.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not update profile.", "error"),
  });

  const passwordMutation = useMutation({
    mutationFn: () =>
      apiRequest("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
    onSuccess: async () => {
      setCurrentPassword("");
      setNewPassword("");
      await refetchUser();
      toast("Password changed. Please sign in again.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Password change failed.", "error"),
  });

  return (
    <PortalShell title="Profile & Security" allowedRoles={["CUSTOMER"]} navItems={ACCOUNT_NAV}>
      <div className="max-w-xl space-y-6">
        <div className="rounded-2xl bg-white p-6 border border-slate-200 space-y-4">
          <h2 className="font-bold text-slate-900">Personal Information</h2>
          <Input label="Email" value={user?.email ?? ""} disabled />
          <Input label="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          <Input label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Button loading={profileMutation.isPending} onClick={() => profileMutation.mutate()}>
            Save Profile
          </Button>
        </div>

        <div className="rounded-2xl bg-white p-6 border border-slate-200 space-y-4">
          <h2 className="font-bold text-slate-900">Change Password</h2>
          <Input
            label="Current Password"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <Input
            label="New Password (min 8 chars)"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <Button
            variant="outline"
            loading={passwordMutation.isPending}
            onClick={() => passwordMutation.mutate()}
          >
            Update Password
          </Button>
        </div>
      </div>
    </PortalShell>
  );
}
