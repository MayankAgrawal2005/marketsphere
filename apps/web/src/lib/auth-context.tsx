"use client";

import React, { createContext, useContext, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { SellerStatus, UserRole } from "@marketsphere/shared";
import { apiRequest, resetAuthRefreshGuard } from "./api";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  role: UserRole;
  isActive: boolean;
  seller?: {
    id: string;
    storeName: string;
    slug: string;
    status: SellerStatus;
    description?: string | null;
  } | null;
  warehouseAssignments?: {
    warehouse: { id: string; code: string; name: string; city: string };
  }[];
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  refetchUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      try {
        const res = await apiRequest<{ user: AuthUser }>("/auth/me");
        return res.user;
      } catch {
        return null;
      }
    },
    retry: false,
    staleTime: 60_000,
  });

  const refetchUser = useCallback(async () => {
    resetAuthRefreshGuard();
    await refetch();
  }, [refetch]);

  const logout = useCallback(async () => {
    try {
      await apiRequest("/auth/logout", { method: "POST", skipAuthRefresh: true });
    } catch {
      // Ignore logout network errors
    }
    resetAuthRefreshGuard();
    // Clear private cached data on logout
    queryClient.clear();
    await refetch();
  }, [queryClient, refetch]);

  return (
    <AuthContext.Provider
      value={{
        user: data ?? null,
        isLoading,
        refetchUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
