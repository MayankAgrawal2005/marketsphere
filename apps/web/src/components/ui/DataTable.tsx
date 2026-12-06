import React from "react";

export function DataTable({
  headers,
  children,
  className = "",
}: {
  headers: { label: string; align?: "left" | "right" | "center"; className?: string }[];
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`ms-card overflow-hidden ${className}`}>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
              {headers.map((h) => (
                <th
                  key={h.label}
                  className={`px-4 py-3.5 text-[12px] font-semibold uppercase tracking-wider text-[#64748B] whitespace-nowrap ${
                    h.align === "right"
                      ? "text-right"
                      : h.align === "center"
                      ? "text-center"
                      : "text-left"
                  } ${h.className ?? ""}`}
                >
                  {h.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0] bg-white text-[14.5px] text-[#344054]">
            {children}
          </tbody>
        </table>
      </div>
    </div>
  );
}
