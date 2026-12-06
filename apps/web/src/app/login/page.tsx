"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { apiRequest, getGuestCartToken } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

type LoginForm = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const { refetchUser } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values: LoginForm) => {
    setServerError(null);
    try {
      const res = await apiRequest<{ user: { role: string } }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          ...values,
          guestCartToken: getGuestCartToken(),
        }),
      });
      await refetchUser();
      void queryClient.invalidateQueries({ queryKey: ["cart"] });
      toast("Signed in successfully.", "success");

      if (res.user.role === "SELLER") router.push("/seller");
      else if (res.user.role === "WAREHOUSE_OPERATOR") router.push("/warehouse");
      else if (res.user.role === "SUPPORT_AGENT") router.push("/support");
      else if (res.user.role === "MARKETPLACE_ADMIN") router.push("/admin");
      else router.push("/");
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Invalid email or password.");
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="rounded-2xl bg-white p-8 border border-slate-200 shadow-xs space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Sign in to MarketSphere</h1>
          <p className="mt-1 text-sm text-slate-600">Access your orders, cart, or store dashboard.</p>
        </div>

        {serverError && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Input
            label="Email address"
            type="email"
            placeholder="you@example.com"
            error={errors.email?.message}
            {...register("email")}
          />
          <Input
            label="Password"
            type="password"
            placeholder="Enter your password"
            error={errors.password?.message}
            {...register("password")}
          />
          <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>
            Sign In
          </Button>
        </form>

        <p className="text-center text-sm text-slate-600">
          New to MarketSphere?{" "}
          <Link href="/register" className="font-medium text-indigo-600 hover:text-indigo-700">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
