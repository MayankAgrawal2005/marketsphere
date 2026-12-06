"use client";

import React from "react";
import type { LucideIcon } from "lucide-react";

export function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "brand",
  glass = false,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon: LucideIcon;
  tone?: "brand" | "success" | "warning" | "danger" | "neutral";
  glass?: boolean;
}) {
  const iconTone =
    tone === "success"
      ? "bg-emerald-50 text-[#059669]"
      : tone === "warning"
      ? "bg-amber-50 text-[#D97706]"
      : tone === "danger"
      ? "bg-rose-50 text-[#DC2626]"
      : tone === "neutral"
      ? "bg-slate-100 text-[#475569]"
      : "bg-[#EEF0FF] text-[#5B45F5]";

  return (
    <div
      className={`${
        glass ? "ms-glass-card rounded-[16px]" : "ms-card"
      } p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_6px_18px_-4px_rgba(16,24,40,0.08)]`}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[14px] font-medium text-[#64748B]">{label}</p>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] ${iconTone}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
      <div className="mt-3 font-heading text-[30px] font-bold tracking-tight text-[#101828] ms-num leading-none">
        {value}
      </div>
      {hint && <p className="mt-2 text-[13px] text-[#64748B]">{hint}</p>}
    </div>
  );
}
