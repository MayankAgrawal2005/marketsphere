"use client";

import React from "react";
import { Loader2 } from "lucide-react";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}

const VARIANT_CLASSES: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary:
    "bg-[#5B45F5] text-white hover:bg-[#4338CA] focus-visible:ring-[#5B45F5] shadow-[0_1px_2px_rgba(67,56,202,0.25)]",
  secondary:
    "bg-[#101828] text-white hover:bg-slate-800 focus-visible:ring-slate-700 shadow-xs",
  outline:
    "border border-[#E2E8F0] bg-white text-[#344054] hover:bg-slate-50 hover:border-slate-300 focus-visible:ring-[#5B45F5] shadow-[0_1px_2px_rgba(16,24,40,0.04)]",
  danger:
    "bg-[#DC2626] text-white hover:bg-rose-700 focus-visible:ring-[#DC2626] shadow-xs",
  ghost:
    "bg-transparent text-[#344054] hover:bg-slate-100/90 hover:text-[#101828] focus-visible:ring-slate-400",
};

const SIZE_CLASSES: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "h-9 px-3.5 text-[13px] rounded-[10px]",
  md: "h-10 px-4 text-[14px] rounded-[10px]",
  lg: "h-12 px-6 text-[15px] rounded-[12px]",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className = "",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap transition-all duration-150 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 cursor-pointer ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}
