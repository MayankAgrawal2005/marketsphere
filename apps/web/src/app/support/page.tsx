"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { PortalShell, SUPPORT_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export default function SupportPortalPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [replyByTicket, setReplyByTicket] = useState<Record<string, string>>({});

  const { data: ticketData } = useQuery({
    queryKey: ["support", "tickets"],
    queryFn: () =>
      apiRequest<{
        tickets: {
          id: string;
          ticketNumber: string;
          subject: string;
          status: string;
          assignedAgentId: string | null;
          customer: { fullName: string; email: string };
          messages: { id: string; body: string; sender: { fullName: string } }[];
        }[];
      }>("/support/tickets"),
  });

  const { data: returnsData } = useQuery({
    queryKey: ["returns", "all"],
    queryFn: () =>
      apiRequest<{
        returns: {
          id: string;
          status: string;
          reason: string;
          order: { orderNumber: string };
          customer: { fullName: string };
        }[];
      }>("/returns"),
  });

  const claimMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/support/tickets/${id}/claim`, { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["support", "tickets"] });
      toast("Ticket claimed.", "success");
    },
  });

  const replyMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) =>
      apiRequest(`/support/tickets/${id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body }),
      }),
    onSuccess: (_, vars) => {
      setReplyByTicket((prev) => ({ ...prev, [vars.id]: "" }));
      void queryClient.invalidateQueries({ queryKey: ["support", "tickets"] });
    },
  });

  const reviewReturnMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "APPROVED" | "REJECTED" }) =>
      apiRequest(`/returns/${id}/review`, {
        method: "POST",
        body: JSON.stringify({ decision, reason: `Reviewed by support (${decision.toLowerCase()})` }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["returns", "all"] });
      toast("Return request updated.", "success");
    },
  });

  return (
    <PortalShell
      title="Support Desk"
      subtitle="Customer tickets, return approvals, and escalations"
      allowedRoles={["SUPPORT_AGENT", "MARKETPLACE_ADMIN"]}
      navItems={SUPPORT_NAV}
    >
      <div className="space-y-8">
        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Support Tickets</h2>
          {(ticketData?.tickets ?? []).map((t) => (
            <div key={t.id} className="rounded-2xl bg-white p-5 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900">
                    {t.ticketNumber} — {t.subject}
                  </p>
                  <p className="text-xs text-slate-500">
                    Customer: {t.customer.fullName} ({t.customer.email})
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge status={t.status}>{t.status}</Badge>
                  {!t.assignedAgentId && (
                    <Button size="sm" variant="outline" onClick={() => claimMutation.mutate(t.id)}>
                      Claim Ticket
                    </Button>
                  )}
                </div>
              </div>
              <div className="text-sm text-slate-700 space-y-1">
                {t.messages.map((m) => (
                  <p key={m.id}>
                    <strong>{m.sender.fullName}:</strong> {m.body}
                  </p>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={replyByTicket[t.id] ?? ""}
                  onChange={(e) => setReplyByTicket({ ...replyByTicket, [t.id]: e.target.value })}
                  placeholder="Write a reply..."
                  className="flex-1 h-9 rounded-lg border border-slate-300 px-3 text-sm"
                />
                <Button
                  size="sm"
                  onClick={() =>
                    replyMutation.mutate({ id: t.id, body: replyByTicket[t.id] ?? "" })
                  }
                >
                  Send
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Return Requests</h2>
          {(returnsData?.returns ?? []).map((r) => (
            <div key={r.id} className="rounded-2xl bg-white p-5 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-bold text-slate-900">
                  Order {r.order.orderNumber} — {r.customer.fullName}
                </p>
                <p className="text-sm text-slate-600">{r.reason}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge status={r.status}>{r.status}</Badge>
                {r.status === "REQUESTED" && (
                  <>
                    <Button
                      size="sm"
                      onClick={() => reviewReturnMutation.mutate({ id: r.id, decision: "APPROVED" })}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => reviewReturnMutation.mutate({ id: r.id, decision: "REJECTED" })}
                    >
                      Reject
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </PortalShell>
  );
}
