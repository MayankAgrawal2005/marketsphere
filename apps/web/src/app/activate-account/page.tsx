"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  ShieldCheck,
  Warehouse,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Badge, humanizeStatus } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { PageTransition } from "@/components/ui/Motion";

interface VerifyResponse {
  valid: boolean;
  fullName: string;
  email: string;
  role: string;
  warehouses: { id: string; code: string; name: string }[];
  expiresAt: string;
}

function ActivateAccountContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [activated, setActivated] = useState(false);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["activate-account", token],
    queryFn: () =>
      apiRequest<VerifyResponse>(
        `/auth/activate-account/verify?token=${encodeURIComponent(token)}`
      ),
    enabled: token.length >= 16,
    retry: false,
  });

  const checks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    match: password.length > 0 && password === confirmPassword,
  };
  const allValid = Object.values(checks).every(Boolean);

  const activateMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ activated: boolean }>("/auth/activate-account", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      }),
    onSuccess: () => {
      setActivated(true);
      setTimeout(() => router.push("/login"), 2200);
    },
  });

  if (!token || token.length < 16) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="ms-card-premium p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-[#DC2626]">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="font-heading text-2xl font-bold text-[#101828]">Invalid Invitation Link</h1>
          <p className="text-[15px] text-[#64748B]">
            This activation link is missing or malformed. Please ask your MarketSphere administrator to resend your invitation.
          </p>
          <Link href="/login" className="inline-block pt-1">
            <Button variant="outline">Back to Sign In</Button>
          </Link>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="ms-card-premium p-8 space-y-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      </div>
    );
  }

  if (isError || !data?.valid) {
    const msg =
      error instanceof Error && error.message.toLowerCase().includes("expired")
        ? "Your invitation has expired."
        : "This invitation link is invalid or has already been used.";
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="ms-card-premium p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-[#DC2626]">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="font-heading text-2xl font-bold text-[#101828]">{msg}</h1>
          <p className="text-[15px] text-[#64748B]">
            Please contact your MarketSphere administrator to request a new activation link.
          </p>
          <Link href="/login" className="inline-block pt-1">
            <Button variant="outline">Go to Sign In</Button>
          </Link>
        </div>
      </div>
    );
  }

  if (activated) {
    return (
      <PageTransition className="mx-auto max-w-md px-4 py-16">
        <div className="ms-card-premium p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-[#059669]">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h1 className="font-heading text-2xl font-bold text-[#101828]">
            Your account is now active.
          </h1>
          <p className="text-[15px] text-[#64748B]">
            Redirecting you to Sign In so you can access your {humanizeStatus(data.role)} workspace...
          </p>
          <Link href="/login" className="inline-block pt-1">
            <Button size="lg">Sign In Now</Button>
          </Link>
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition className="mx-auto max-w-md px-4 py-12">
      <div className="ms-card-premium p-6 sm:p-8 space-y-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#EEF0FF] px-3 py-1 text-[12px] font-semibold text-[#4338CA]">
            <ShieldCheck className="h-3.5 w-3.5" />
            MarketSphere Staff Activation
          </div>
          <h1 className="font-heading text-[26px] font-bold text-[#101828]">
            Welcome, {data.fullName}
          </h1>
          <p className="text-[14.5px] text-[#64748B]">
            Create a secure password to activate your account ({data.email}).
          </p>
        </div>

        <div className="rounded-[14px] bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 flex flex-wrap items-center gap-2 text-[13.5px]">
          <Badge tone="info">{humanizeStatus(data.role)}</Badge>
          {data.warehouses.map((w) => (
            <span
              key={w.id}
              className="inline-flex items-center gap-1 text-[#344054] font-medium"
            >
              <Warehouse className="h-3.5 w-3.5 text-[#5B45F5]" />
              {w.name} ({w.code})
            </span>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (allValid && !activateMutation.isPending) {
              activateMutation.mutate();
            }
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <label htmlFor="new-password" className="block text-[14px] font-medium text-[#344054]">
              New Password
            </label>
            <div className="relative">
              <input
                id="new-password"
                type={showPass ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="Create a strong password"
                className="w-full h-11 pl-3.5 pr-10 rounded-[10px] border border-[#E2E8F0] bg-white text-[15px] text-[#101828] focus:outline-none focus:ring-2 focus:ring-[#5B45F5]/25 focus:border-[#5B45F5]"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#101828] cursor-pointer"
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="confirm-password"
              className="block text-[14px] font-medium text-[#344054]"
            >
              Confirm Password
            </label>
            <div className="relative">
              <input
                id="confirm-password"
                type={showConfirm ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                placeholder="Re-enter your password"
                className="w-full h-11 pl-3.5 pr-10 rounded-[10px] border border-[#E2E8F0] bg-white text-[15px] text-[#101828] focus:outline-none focus:ring-2 focus:ring-[#5B45F5]/25 focus:border-[#5B45F5]"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                aria-label={showConfirm ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#101828] cursor-pointer"
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <ul className="space-y-1.5 text-[13px] bg-[#F8FAFC] rounded-[12px] p-3.5 border border-[#E2E8F0]">
            {[
              { ok: checks.length, text: "At least 8 characters" },
              { ok: checks.upper, text: "One uppercase letter (A–Z)" },
              { ok: checks.lower, text: "One lowercase letter (a–z)" },
              { ok: checks.number, text: "One number (0–9)" },
              { ok: checks.match, text: "Passwords match" },
            ].map((rule) => (
              <li
                key={rule.text}
                className={`flex items-center gap-2 ${
                  rule.ok ? "text-[#059669] font-medium" : "text-[#64748B]"
                }`}
              >
                <CheckCircle2
                  className={`h-3.5 w-3.5 shrink-0 ${
                    rule.ok ? "text-[#059669]" : "text-slate-300"
                  }`}
                />
                {rule.text}
              </li>
            ))}
          </ul>

          {activateMutation.isError && (
            <p className="text-[13.5px] font-medium text-[#DC2626] bg-rose-50 border border-rose-200 rounded-[10px] px-3.5 py-2.5">
              {activateMutation.error instanceof Error
                ? activateMutation.error.message
                : "Could not activate account."}
            </p>
          )}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={!allValid || activateMutation.isPending}
            loading={activateMutation.isPending}
          >
            Activate Account
          </Button>
        </form>
      </div>
    </PageTransition>
  );
}

export default function ActivateAccountPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md px-4 py-16">
          <Skeleton className="h-72 w-full rounded-[20px]" />
        </div>
      }
    >
      <ActivateAccountContent />
    </Suspense>
  );
}
