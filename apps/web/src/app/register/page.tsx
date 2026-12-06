"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { apiRequest } from "@/lib/api";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

const customerSchema = z.object({
  fullName: z.string().min(2, "Full name is required"),
  email: z.string().email("Valid email required"),
  phone: z.string().optional(),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

const sellerSchema = z.object({
  fullName: z.string().min(2, "Full name is required"),
  email: z.string().email("Valid email required"),
  phone: z.string().min(7, "Contact phone is required"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  storeName: z.string().min(2, "Store name is required"),
  description: z.string().min(10, "Tell shoppers about your store (min 10 chars)"),
  businessAddress: z.string().min(5, "Business address is required"),
});

function RegisterContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();
  const [mode, setMode] = useState<"customer" | "seller">(
    searchParams.get("role") === "seller" ? "seller" : "customer"
  );
  const [error, setError] = useState<string | null>(null);

  const custForm = useForm<z.infer<typeof customerSchema>>({
    resolver: zodResolver(customerSchema),
  });
  const sellerForm = useForm<z.infer<typeof sellerSchema>>({
    resolver: zodResolver(sellerSchema),
  });

  const submitCustomer = async (values: z.infer<typeof customerSchema>) => {
    setError(null);
    try {
      await apiRequest("/auth/register", {
        method: "POST",
        body: JSON.stringify(values),
      });
      toast("Account created! Please sign in.", "success");
      router.push("/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    }
  };

  const submitSeller = async (values: z.infer<typeof sellerSchema>) => {
    setError(null);
    try {
      await apiRequest("/auth/register-seller", {
        method: "POST",
        body: JSON.stringify(values),
      });
      toast("Seller application submitted! Sign in to track approval status.", "success");
      router.push("/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Seller application failed.");
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <div className="rounded-2xl bg-white p-8 border border-slate-200 shadow-xs space-y-6">
        <div className="flex rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setMode("customer")}
            className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
              mode === "customer" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
            }`}
          >
            Customer Account
          </button>
          <button
            type="button"
            onClick={() => setMode("seller")}
            className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
              mode === "seller" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
            }`}
          >
            Become a Seller
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {mode === "customer" ? (
          <form onSubmit={custForm.handleSubmit(submitCustomer)} className="space-y-4">
            <h1 className="text-xl font-bold text-slate-900">Create your MarketSphere account</h1>
            <Input
              label="Full name"
              error={custForm.formState.errors.fullName?.message}
              {...custForm.register("fullName")}
            />
            <Input
              label="Email address"
              type="email"
              error={custForm.formState.errors.email?.message}
              {...custForm.register("email")}
            />
            <Input
              label="Phone (optional)"
              error={custForm.formState.errors.phone?.message}
              {...custForm.register("phone")}
            />
            <Input
              label="Password"
              type="password"
              error={custForm.formState.errors.password?.message}
              {...custForm.register("password")}
            />
            <Button type="submit" size="lg" className="w-full" loading={custForm.formState.isSubmitting}>
              Create Account
            </Button>
          </form>
        ) : (
          <form onSubmit={sellerForm.handleSubmit(submitSeller)} className="space-y-4">
            <h1 className="text-xl font-bold text-slate-900">Apply to sell on MarketSphere</h1>
            <p className="text-xs text-slate-600">
              Seller applications are reviewed by our marketplace team before listings go live.
            </p>
            <Input
              label="Applicant full name"
              error={sellerForm.formState.errors.fullName?.message}
              {...sellerForm.register("fullName")}
            />
            <Input
              label="Store name"
              error={sellerForm.formState.errors.storeName?.message}
              {...sellerForm.register("storeName")}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Business email"
                type="email"
                error={sellerForm.formState.errors.email?.message}
                {...sellerForm.register("email")}
              />
              <Input
                label="Business phone"
                error={sellerForm.formState.errors.phone?.message}
                {...sellerForm.register("phone")}
              />
            </div>
            <Input
              label="Business address"
              error={sellerForm.formState.errors.businessAddress?.message}
              {...sellerForm.register("businessAddress")}
            />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Store description</label>
              <textarea
                rows={3}
                className="w-full rounded-lg border border-slate-300 p-3 text-sm"
                {...sellerForm.register("description")}
              />
              {sellerForm.formState.errors.description && (
                <p className="text-xs text-rose-600">{sellerForm.formState.errors.description.message}</p>
              )}
            </div>
            <Input
              label="Password"
              type="password"
              error={sellerForm.formState.errors.password?.message}
              {...sellerForm.register("password")}
            />
            <Button type="submit" size="lg" className="w-full" loading={sellerForm.formState.isSubmitting}>
              Submit Seller Application
            </Button>
          </form>
        )}

        <p className="text-center text-sm text-slate-600">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-indigo-600">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Loading...</div>}>
      <RegisterContent />
    </Suspense>
  );
}
