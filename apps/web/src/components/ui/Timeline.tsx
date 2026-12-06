import React from "react";
import { Check } from "lucide-react";

export interface TimelineStep {
  label: string;
  description?: string;
  date?: string;
  state: "done" | "current" | "upcoming" | "danger";
}

export function Timeline({ steps }: { steps: TimelineStep[] }) {
  return (
    <ol className="relative space-y-4">
      {steps.map((step, idx) => {
        const isLast = idx === steps.length - 1;
        return (
          <li key={`${step.label}-${idx}`} className="relative flex gap-3.5">
            {!isLast && (
              <span
                className={`absolute left-[13px] top-7 bottom-[-16px] w-[2px] ${
                  step.state === "done" ? "bg-[#5B45F5]" : "bg-[#E2E8F0]"
                }`}
                aria-hidden="true"
              />
            )}
            <span
              className={`relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                step.state === "done"
                  ? "bg-[#5B45F5] border-[#5B45F5] text-white"
                  : step.state === "current"
                  ? "bg-[#EEF0FF] border-[#5B45F5] text-[#5B45F5] ring-4 ring-[#EEF0FF]"
                  : step.state === "danger"
                  ? "bg-rose-50 border-[#DC2626] text-[#DC2626]"
                  : "bg-white border-[#E2E8F0] text-slate-400"
              }`}
            >
              {step.state === "done" ? <Check className="h-3.5 w-3.5" /> : idx + 1}
            </span>
            <div className="min-w-0 flex-1 pb-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p
                  className={`text-[14px] font-semibold ${
                    step.state === "upcoming" ? "text-[#64748B]" : "text-[#101828]"
                  }`}
                >
                  {step.label}
                </p>
                {step.date && (
                  <span className="text-[12px] text-[#64748B] ms-num">{step.date}</span>
                )}
              </div>
              {step.description && (
                <p className="mt-0.5 text-[13px] text-[#64748B]">{step.description}</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
