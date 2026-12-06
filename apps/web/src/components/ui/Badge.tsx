import React from "react";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-slate-100 text-slate-700 border-slate-200",
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warning: "bg-amber-50 text-amber-800 border-amber-200",
  danger: "bg-rose-50 text-rose-700 border-rose-200",
  info: "bg-indigo-50 text-indigo-700 border-indigo-200",
};

export function statusToTone(status: string): BadgeTone {
  switch (status) {
    case "ACTIVE":
    case "APPROVED":
    case "CONFIRMED":
    case "DELIVERED":
    case "SUCCEEDED":
    case "COMPLETED":
    case "RESOLVED":
    case "INSPECTED_RESTOCKABLE":
      return "success";
    case "PENDING":
    case "PENDING_PAYMENT":
    case "PROCESSING":
    case "REQUESTED":
    case "CLAIMED":
    case "PICKED":
    case "PACKED":
    case "PARTIALLY_SHIPPED":
    case "PARTIALLY_DELIVERED":
    case "PARTIALLY_REFUNDED":
    case "ASSIGNED":
    case "IN_PROGRESS":
      return "warning";
    case "SHIPPED":
    case "DISPATCHED":
    case "IN_TRANSIT":
    case "OPEN":
    case "REQUIRES_ACTION":
      return "info";
    case "CANCELLED":
    case "REJECTED":
    case "SUSPENDED":
    case "FAILED":
    case "ESCALATED":
    case "INSPECTED_DAMAGED":
      return "danger";
    default:
      return "neutral";
  }
}

export function Badge({
  tone,
  status,
  children,
  className = "",
}: {
  tone?: BadgeTone;
  status?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const resolvedTone = tone ?? (status ? statusToTone(status) : "neutral");
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${TONE_CLASSES[resolvedTone]} ${className}`}
    >
      {children}
    </span>
  );
}
