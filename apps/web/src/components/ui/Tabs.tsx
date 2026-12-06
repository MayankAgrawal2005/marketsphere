"use client";

import React from "react";
import { motion } from "motion/react";

export interface TabItem {
  id: string;
  label: string;
  count?: number;
}

export function Tabs({
  items,
  activeId,
  onChange,
  layoutId = "ms-tabs",
}: {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  layoutId?: string;
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1 rounded-[14px] bg-slate-100/90 p-1 border border-[#E2E8F0]">
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={`relative px-3.5 py-2 rounded-[10px] text-[14px] font-medium transition-colors cursor-pointer ${
              active ? "text-[#101828]" : "text-[#64748B] hover:text-[#344054]"
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 rounded-[10px] bg-white shadow-[0_1px_3px_rgba(16,24,40,0.08)] border border-[#E2E8F0]/70"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-2">
              {item.label}
              {typeof item.count === "number" && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[11px] font-semibold ms-num ${
                    active ? "bg-[#EEF0FF] text-[#5B45F5]" : "bg-slate-200/80 text-[#475569]"
                  }`}
                >
                  {item.count}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
