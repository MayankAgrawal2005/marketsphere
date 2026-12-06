"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Headphones,
  MessageSquare,
  RotateCcw,
  CheckCircle2,
  UserCheck,
  Send,
  Lock,
} from "lucide-react";
import { formatINR } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { PortalShell, SUPPORT_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { MetricCard } from "@/components/ui/MetricCard";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { PageTransition } from "@/components/ui/Motion";
import { useToast } from "@/components/ui/Toast";

export default function SupportPortalPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState("tickets");
  const [replyByTicket, setReplyByTicket] = useState<Record<string, string>>({});
  const [internalMap, setInternalMap] = useState<Record<string, boolean>>({});

  const { data: ticketData, isLoading: ticketsLoading } = useQuery({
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

  const { data: returnsData, isLoading: returnsLoading } = useQuery({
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
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: "IN_PROGRESS" | "ESCALATED" | "RESOLVED";
    }) =>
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
        body: JSON.stringify({
          decision,
          reason: `Reviewed by support (${decision.toLowerCase()})`,
        }),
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

  const tickets = ticketData?.tickets ?? [];
  const returns = returnsData?.returns ?? [];

  const assignedTickets = useMemo(
    () => tickets.filter((t) => t.assignedAgentId === user?.id),
    [tickets, user?.id]
  );

  const openCount = tickets.filter((t) => t.status !== "RESOLVED" && t.status !== "CLOSED").length;
  const resolvedCount = tickets.filter((t) => t.status === "RESOLVED" || t.status === "CLOSED").length;
  const pendingReturnsCount = returns.filter((r) => r.status === "REQUESTED").length;

  const displayedTickets = activeTab === "assigned" ? assignedTickets : tickets;

  return (
    <PortalShell
      title="Support Workspace"
      subtitle="Customer tickets, return approvals, dispute escalation, and eligible refunds"
      allowedRoles={["SUPPORT_AGENT", "MARKETPLACE_ADMIN"]}
      navItems={SUPPORT_NAV}
    >
      <PageTransition className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            label="Open Tickets"
            value={openCount}
            hint="Awaiting resolution"
            icon={MessageSquare}
            tone="brand"
            glass
          />
          <MetricCard
            label="My Assigned Cases"
            value={assignedTickets.length}
            hint="Assigned to your queue"
            icon={UserCheck}
            tone="warning"
            glass
          />
          <MetricCard
            label="Pending Returns"
            value={pendingReturnsCount}
            hint="Awaiting support review"
            icon={RotateCcw}
            tone={pendingReturnsCount > 0 ? "danger" : "neutral"}
          />
          <MetricCard
            label="Resolved Cases"
            value={resolvedCount}
            hint="Completed support tickets"
            icon={CheckCircle2}
            tone="success"
          />
        </div>

        <Tabs
          layoutId="support-tabs"
          activeId={activeTab}
          onChange={setActiveTab}
          items={[
            { id: "tickets", label: "Support Tickets", count: tickets.length },
            { id: "assigned", label: "My Assigned Tickets", count: assignedTickets.length },
            { id: "returns", label: "Return & Refund Requests", count: returns.length },
          ]}
        />

        {activeTab !== "returns" ? (
          ticketsLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-36 w-full rounded-[16px]" />
              <Skeleton className="h-36 w-full rounded-[16px]" />
            </div>
          ) : displayedTickets.length === 0 ? (
            <EmptyState
              icon={Headphones}
              title={
                activeTab === "assigned"
                  ? "No support tickets assigned to you"
                  : "No support tickets right now"
              }
              description={
                activeTab === "assigned"
                  ? "Claim an open ticket from the Support Tickets tab to start working on it."
                  : "No support tickets right now. New customer requests will appear here."
              }
            />
          ) : (
            <div className="space-y-4">
              {displayedTickets.map((t) => (
                <div key={t.id} className="ms-card p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                    <div>
                      <p className="font-heading text-[17px] font-bold text-[#101828]">
                        <span className="ms-num text-[#5B45F5] mr-1.5">{t.ticketNumber}</span>—{" "}
                        {t.subject}
                      </p>
                      <p className="text-[13.5px] text-[#64748B] mt-0.5">
                        Customer:{" "}
                        <span className="font-medium text-[#344054]">{t.customer.fullName}</span> (
                        {t.customer.email})
                        {t.order ? ` · Order ${t.order.orderNumber}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge status={t.status}>{t.status}</Badge>
                      {!t.assignedAgentId && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => claimMutation.mutate(t.id)}
                        >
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

                  {t.messages.length > 0 && (
                    <div className="space-y-2">
                      {t.messages.map((m) => (
                        <div
                          key={m.id}
                          className={`rounded-[12px] px-3.5 py-2.5 text-[14px] ${
                            m.isInternal
                              ? "bg-amber-50 border border-amber-200 text-amber-950"
                              : "bg-[#F8FAFC] border border-[#E2E8F0] text-[#344054]"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 text-[12.5px] font-semibold mb-0.5">
                            {m.isInternal && <Lock className="h-3 w-3 text-[#D97706]" />}
                            <span className="text-[#101828]">{m.sender.fullName}</span>
                            {m.isInternal && (
                              <span className="text-[11px] uppercase tracking-wider text-[#D97706]">
                                Internal Note
                              </span>
                            )}
                          </div>
                          <p>{m.body}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <input
                      type="text"
                      value={replyByTicket[t.id] ?? ""}
                      onChange={(e) =>
                        setReplyByTicket({ ...replyByTicket, [t.id]: e.target.value })
                      }
                      placeholder="Write a customer reply or internal note..."
                      className="flex-1 h-10 rounded-[10px] border border-[#E2E8F0] px-3.5 text-[14.5px] min-w-52"
                    />
                    <label className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#344054] cursor-pointer px-2">
                      <input
                        type="checkbox"
                        checked={!!internalMap[t.id]}
                        onChange={(e) =>
                          setInternalMap({ ...internalMap, [t.id]: e.target.checked })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-[#5B45F5]"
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
                      <Send className="h-3.5 w-3.5" />
                      Send
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : returnsLoading ? (
          <Skeleton className="h-36 w-full rounded-[16px]" />
        ) : returns.length === 0 ? (
          <EmptyState
            icon={RotateCcw}
            title="No return or refund requests awaiting review"
            description="Customer return requests and warehouse-inspected refunds will appear here."
          />
        ) : (
          <div className="space-y-4">
            {returns.map((r) => {
              const refundablePaise = r.items.reduce((s, i) => s + i.refundAmountPaise, 0);
              return (
                <div
                  key={r.id}
                  className="ms-card p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <p className="font-heading text-[16.5px] font-bold text-[#101828]">
                      Order <span className="ms-num">{r.order.orderNumber}</span> —{" "}
                      {r.customer.fullName}
                    </p>
                    <p className="text-[14px] text-[#64748B]">
                      {r.reason} · Refundable:{" "}
                      <strong className="text-[#101828] ms-num">
                        {formatINR(refundablePaise)}
                      </strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge status={r.status}>{r.status}</Badge>
                    {r.status === "REQUESTED" && (
                      <>
                        <Button
                          size="sm"
                          onClick={() =>
                            reviewReturnMutation.mutate({ id: r.id, decision: "APPROVED" })
                          }
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            reviewReturnMutation.mutate({ id: r.id, decision: "REJECTED" })
                          }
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
        )}
      </PageTransition>
    </PortalShell>
  );
}
