import React from "react";
import type { LucideIcon } from "lucide-react";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-[18px] border border-dashed border-slate-300/90 bg-white px-6 py-14 text-center shadow-[0_1px_2px_rgba(16,24,40,0.03)]">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EEF0FF] text-[#5B45F5]">
        <Icon className="h-7 w-7" />
      </div>
      <h3 className="font-heading text-lg font-semibold text-[#101828]">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-[15px] text-[#64748B] leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}
