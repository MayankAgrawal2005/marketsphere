"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatINR } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, SUPPORT_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export default function SupportPortalPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [replyByTicket, setReplyByTicket] = useState<Record<string, string>>({});
  const [internalMap, setInternalMap] = useState<Record<string, boolean>>({});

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
          order?: { id: string; orderNumber: string; status: string } | null;
          messages: { id: string; body: string; isInternal: boolean; sender: { fullName: string } }[];
        }[];
      }>("/support/tickets"),
  });

  const { data: returnsData } = useQuery({
    queryKey: ["returns", "all"],
    queryFn: () =>
      apiRequest<{
        returns: {
          id: string;
          orderId: string;
          status: string;
          reason: string;
          order: { id: string; orderNumber: string };
          customer: { fullName: string };
          items: { id: string; refundAmountPaise: number }[];
          refunds: { id: string; status: string }[];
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
    mutationFn: ({ id, body, isInternal }: { id: string; body: string; isInternal: boolean }) =>
      apiRequest(`/support/tickets/${id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body, isInternal }),
      }),
    onSuccess: (_, vars) => {
      setReplyByTicket((prev) => ({ ...prev, [vars.id]: "" }));
      void queryClient.invalidateQueries({ queryKey: ["support", "tickets"] });
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "IN_PROGRESS" | "ESCALATED" | "RESOLVED" }) =>
      apiRequest(`/support/tickets/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["support", "tickets"] });
      toast("Ticket status updated.", "success");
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

  const refundMutation = useMutation({
    mutationFn: (ret: { id: string; orderId: string; amountPaise: number }) =>
      apiRequest("/refunds", {
        method: "POST",
        body: JSON.stringify({
          orderId: ret.orderId,
          returnRequestId: ret.id,
          amountPaise: ret.amountPaise,
          reason: "Approved return refund",
          idempotencyKey: `sup-ref-${ret.id}`,
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["returns", "all"] });
      toast("Test refund processed.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Refund failed.", "error"),
  });

  return (
    <PortalShell
      title="Support Workspace"
      subtitle="Customer tickets, return approvals, dispute escalation, and eligible refunds"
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
                    {t.order ? ` · Order ${t.order.orderNumber}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge status={t.status}>{t.status}</Badge>
                  {!t.assignedAgentId && (
                    <Button size="sm" variant="outline" onClick={() => claimMutation.mutate(t.id)}>
                      Claim Ticket
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => statusMutation.mutate({ id: t.id, status: "ESCALATED" })}
                  >
                    Escalate
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => statusMutation.mutate({ id: t.id, status: "RESOLVED" })}
                  >
                    Resolve
                  </Button>
                </div>
              </div>
              <div className="text-sm text-slate-700 space-y-1">
                {t.messages.map((m) => (
                  <p
                    key={m.id}
                    className={m.isInternal ? "bg-amber-50 px-2.5 py-1 rounded text-amber-900 text-xs" : ""}
                  >
                    <strong>{m.sender.fullName}{m.isInternal ? " (Internal)" : ""}:</strong> {m.body}
                  </p>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={replyByTicket[t.id] ?? ""}
                  onChange={(e) => setReplyByTicket({ ...replyByTicket, [t.id]: e.target.value })}
                  placeholder="Write a reply or internal note..."
                  className="flex-1 h-9 rounded-lg border border-slate-300 px-3 text-sm min-w-48"
                />
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!internalMap[t.id]}
                    onChange={(e) => setInternalMap({ ...internalMap, [t.id]: e.target.checked })}
                  />
                  Internal Note
                </label>
                <Button
                  size="sm"
                  disabled={!(replyByTicket[t.id] ?? "").trim()}
                  onClick={() =>
                    replyMutation.mutate({
                      id: t.id,
                      body: replyByTicket[t.id] ?? "",
                      isInternal: !!internalMap[t.id],
                    })
                  }
                >
                  Send
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Return & Refund Requests</h2>
          {(returnsData?.returns ?? []).map((r) => {
            const refundablePaise = r.items.reduce((s, i) => s + i.refundAmountPaise, 0);
            return (
              <div key={r.id} className="rounded-2xl bg-white p-5 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-bold text-slate-900">
                    Order {r.order.orderNumber} — {r.customer.fullName}
                  </p>
                  <p className="text-sm text-slate-600">
                    {r.reason} · Refundable: {formatINR(refundablePaise)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge status={r.status}>{r.status.replaceAll("_", " ")}</Badge>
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
                  {(r.status === "INSPECTED_RESTOCKABLE" || r.status === "INSPECTED_DAMAGED") &&
                    r.refunds.length === 0 &&
                    refundablePaise > 0 && (
                      <Button
                        size="sm"
                        onClick={() =>
                          refundMutation.mutate({
                            id: r.id,
                            orderId: r.order.id,
                            amountPaise: refundablePaise,
                          })
                        }
                      >
                        Issue Refund ({formatINR(refundablePaise)})
                      </Button>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </PortalShell>
  );
}
