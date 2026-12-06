"use client";

import React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatISTDateTime } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, ACCOUNT_NAV } from "@/components/ui/PortalShell";
import { Button } from "@/components/ui/Button";

export default function CustomerNotificationsPage() {
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ["notifications", "me"],
    queryFn: () =>
      apiRequest<{
        notifications: {
          id: string;
          title: string;
          message: string;
          link?: string | null;
          readAt: string | null;
          createdAt: string;
        }[];
      }>("/users/me/notifications"),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/users/me/notifications/${id}/read`, { method: "POST" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["notifications", "me"] }),
  });

  return (
    <PortalShell title="Notifications" allowedRoles={["CUSTOMER"]} navItems={ACCOUNT_NAV}>
      <div className="space-y-3">
        {(data?.notifications.length ?? 0) === 0 ? (
          <div className="rounded-2xl bg-white p-8 border border-slate-200 text-sm text-slate-600">
            No notifications yet.
          </div>
        ) : (
          data!.notifications.map((n) => (
            <div
              key={n.id}
              className={`rounded-2xl p-4 border flex items-center justify-between gap-4 ${
                n.readAt ? "bg-white border-slate-200" : "bg-indigo-50/40 border-indigo-200"
              }`}
            >
              <div>
                <p className="font-semibold text-slate-900 text-sm">{n.title}</p>
                <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                <p className="text-[11px] text-slate-400 mt-1">{formatISTDateTime(n.createdAt)}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {n.link && (
                  <Link href={n.link}>
                    <Button size="sm" variant="outline">
                      View
                    </Button>
                  </Link>
                )}
                {!n.readAt && (
                  <Button size="sm" variant="ghost" onClick={() => markReadMutation.mutate(n.id)}>
                    Mark read
                  </Button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </PortalShell>
  );
}
