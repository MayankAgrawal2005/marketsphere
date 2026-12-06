import React from "react";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-slate-100 text-slate-700 border-slate-200/80",
  success: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
  warning: "bg-amber-50 text-amber-800 border-amber-200/80",
  danger: "bg-rose-50 text-rose-700 border-rose-200/80",
  info: "bg-[#EEF0FF] text-[#4338CA] border-indigo-200/80",
};

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
  DRAFT: "Draft",
  ARCHIVED: "Archived",
  PENDING: "Pending",
  PENDING_APPROVAL: "Pending approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  SUSPENDED: "Suspended",
  OUT_OF_STOCK: "Out of stock",
  REQUESTED: "Requested",
  IN_TRANSIT: "In transit",
  DISPATCHED: "In transit",
  RECEIVING: "Receiving",
  PARTIALLY_RECEIVED: "Partially received",
  COMPLETED: "Completed",
  PENDING_PAYMENT: "Payment pending",
  CONFIRMED: "Confirmed",
  PROCESSING: "Processing",
  PICKED: "Picked",
  PACKED: "Packed",
  SHIPPED: "Shipped",
  PARTIALLY_SHIPPED: "Partially shipped",
  DELIVERED: "Delivered",
  PARTIALLY_DELIVERED: "Partially delivered",
  CANCELLED: "Cancelled",
  SUCCEEDED: "Payment successful",
  FAILED: "Payment failed",
  REQUIRES_ACTION: "Action required",
  REFUND_PENDING: "Refund pending",
  PARTIALLY_REFUNDED: "Partially refunded",
  REFUNDED: "Refunded",
  OPEN: "Open",
  CLAIMED: "Claimed",
  ASSIGNED: "Assigned",
  IN_PROGRESS: "In progress",
  AWAITING_CUSTOMER: "Awaiting customer",
  ESCALATED: "Escalated",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
  INSPECTED_RESTOCKABLE: "Restockable",
  INSPECTED_DAMAGED: "Damaged",
  CUSTOMER: "Customer",
  SELLER: "Seller",
  WAREHOUSE_OPERATOR: "Warehouse staff",
  SUPPORT_AGENT: "Support agent",
  MARKETPLACE_ADMIN: "Administrator",
};

export function humanizeStatus(status: string): string {
  if (!status) return "";
  const upper = status.toUpperCase();
  if (STATUS_LABELS[upper]) return STATUS_LABELS[upper];
  return status
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function statusToTone(status: string): BadgeTone {
  switch (status?.toUpperCase()) {
    case "ACTIVE":
    case "APPROVED":
    case "CONFIRMED":
    case "DELIVERED":
    case "SUCCEEDED":
    case "COMPLETED":
    case "RESOLVED":
    case "CLOSED":
    case "INSPECTED_RESTOCKABLE":
      return "success";
    case "PENDING":
    case "PENDING_APPROVAL":
    case "PENDING_PAYMENT":
    case "PROCESSING":
    case "REQUESTED":
    case "CLAIMED":
    case "PICKED":
    case "PACKED":
    case "RECEIVING":
    case "PARTIALLY_RECEIVED":
    case "PARTIALLY_SHIPPED":
    case "PARTIALLY_DELIVERED":
    case "PARTIALLY_REFUNDED":
    case "REFUND_PENDING":
    case "ASSIGNED":
    case "IN_PROGRESS":
    case "AWAITING_CUSTOMER":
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
    case "OUT_OF_STOCK":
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
  children?: React.ReactNode;
  className?: string;
}) {
  const resolvedTone = tone ?? (status ? statusToTone(status) : "neutral");
  const content =
    typeof children === "string" && status && children === status
      ? humanizeStatus(status)
      : children ?? (status ? humanizeStatus(status) : null);

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${TONE_CLASSES[resolvedTone]} ${className}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          resolvedTone === "success"
            ? "bg-emerald-500"
            : resolvedTone === "warning"
            ? "bg-amber-500"
            : resolvedTone === "danger"
            ? "bg-rose-500"
            : resolvedTone === "info"
            ? "bg-[#5B45F5]"
            : "bg-slate-400"
        }`}
        aria-hidden="true"
      />
      {content}
    </span>
  );
}
