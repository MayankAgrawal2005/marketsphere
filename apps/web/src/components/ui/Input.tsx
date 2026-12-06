"use client";

import React from "react";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, className = "", id, ...props }, ref) => {
    const inputId = id ?? props.name;
    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="block text-[14px] font-medium text-[#344054]">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          className={`w-full h-11 px-3.5 rounded-[10px] border bg-white text-[15px] text-[#101828] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#5B45F5]/25 focus:border-[#5B45F5] transition-all duration-150 disabled:bg-slate-50 disabled:text-slate-500 ${
            error ? "border-[#DC2626]" : "border-[#E2E8F0] hover:border-slate-300"
          } ${className}`}
          {...props}
        />
        {hint && !error && <p className="text-[13px] text-[#64748B]">{hint}</p>}
        {error && <p className="text-[13px] font-medium text-[#DC2626]">{error}</p>}
      </div>
    );
  }
);
Input.displayName = "Input";

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, className = "", id, children, ...props }, ref) => {
    const selectId = id ?? props.name;
    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={selectId} className="block text-[14px] font-medium text-[#344054]">
            {label}
          </label>
        )}
        <select
          ref={ref}
          id={selectId}
          className={`w-full h-11 px-3.5 rounded-[10px] border bg-white text-[15px] text-[#101828] focus:outline-none focus:ring-2 focus:ring-[#5B45F5]/25 focus:border-[#5B45F5] transition-all duration-150 ${
            error ? "border-[#DC2626]" : "border-[#E2E8F0] hover:border-slate-300"
          } ${className}`}
          {...props}
        >
          {children}
        </select>
        {error && <p className="text-[13px] font-medium text-[#DC2626]">{error}</p>}
      </div>
    );
  }
);
Select.displayName = "Select";

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, error, className = "", id, ...props }, ref) => {
    const textareaId = id ?? props.name;
    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={textareaId} className="block text-[14px] font-medium text-[#344054]">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          className={`w-full px-3.5 py-2.5 rounded-[10px] border bg-white text-[15px] text-[#101828] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#5B45F5]/25 focus:border-[#5B45F5] transition-all duration-150 ${
            error ? "border-[#DC2626]" : "border-[#E2E8F0] hover:border-slate-300"
          } ${className}`}
          {...props}
        />
        {error && <p className="text-[13px] font-medium text-[#DC2626]">{error}</p>}
      </div>
    );
  }
);
Textarea.displayName = "Textarea";
