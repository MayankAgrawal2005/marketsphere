"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatISTDateTime } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, ACCOUNT_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

export default function CustomerSupportPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("Order Inquiry");
  const [message, setMessage] = useState("");

  const { data } = useQuery({
    queryKey: ["support", "tickets"],
    queryFn: () =>
      apiRequest<{
        tickets: {
          id: string;
          ticketNumber: string;
          subject: string;
          status: string;
          createdAt: string;
          messages: { id: string; body: string; createdAt: string; sender: { fullName: string } }[];
        }[];
      }>("/support/tickets"),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest("/support/tickets", {
        method: "POST",
        body: JSON.stringify({ subject, category, message }),
      }),
    onSuccess: () => {
      setSubject("");
      setMessage("");
      void queryClient.invalidateQueries({ queryKey: ["support", "tickets"] });
      toast("Support request submitted.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Could not submit ticket.", "error"),
  });

  return (
    <PortalShell title="Support Requests" navItems={ACCOUNT_NAV}>
      <div className="space-y-6">
        <div className="rounded-2xl bg-white p-6 border border-slate-200 space-y-4">
          <h2 className="font-bold text-slate-900">Create Support Request</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="How can we help?"
            />
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
              >
                <option>Order Inquiry</option>
                <option>Delivery Issue</option>
                <option>Return or Refund</option>
                <option>Account & Security</option>
              </select>
            </div>
          </div>
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Provide details..."
            className="w-full rounded-lg border border-slate-300 p-3 text-sm"
          />
          <Button
            loading={createMutation.isPending}
            disabled={!subject.trim() || !message.trim()}
            onClick={() => createMutation.mutate()}
          >
            Submit Request
          </Button>
        </div>

        <div className="space-y-3">
          {(data?.tickets ?? []).map((t) => (
            <div key={t.id} className="rounded-2xl bg-white p-5 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <p className="font-bold text-slate-900">
                  {t.ticketNumber} — {t.subject}
                </p>
                <Badge status={t.status}>{t.status}</Badge>
              </div>
              <p className="text-xs text-slate-500">{formatISTDateTime(t.createdAt)}</p>
              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-sm">
                {t.messages.map((m) => (
                  <p key={m.id} className="text-slate-700">
                    <strong>{m.sender.fullName}:</strong> {m.body}
                  </p>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </PortalShell>
  );
}
