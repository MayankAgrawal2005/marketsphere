"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ShoppingCart,
  Search,
  User,
  LogOut,
  Store,
  Warehouse,
  Headphones,
  ShieldCheck,
  Package,
  Menu,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest } from "@/lib/api";

export function Navbar() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);

  const { data: cartData } = useQuery({
    queryKey: ["cart"],
    queryFn: () => apiRequest<{ items: { quantity: number }[] }>("/cart"),
    staleTime: 10_000,
  });

  const cartCount = (cartData?.items ?? []).reduce((s, i) => s + i.quantity, 0);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = search.trim();
    router.push(q ? `/products?search=${encodeURIComponent(q)}` : "/products");
  };

  const portalLink =
    user?.role === "SELLER"
      ? { href: "/seller", label: "Seller Portal", icon: Store }
      : user?.role === "WAREHOUSE_OPERATOR"
      ? { href: "/warehouse", label: "Warehouse", icon: Warehouse }
      : user?.role === "SUPPORT_AGENT"
      ? { href: "/support", label: "Support Desk", icon: Headphones }
      : user?.role === "MARKETPLACE_ADMIN"
      ? { href: "/admin", label: "Admin Console", icon: ShieldCheck }
      : null;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2 font-bold text-xl text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white text-sm font-bold">
              M
            </span>
            <span>MarketSphere</span>
          </Link>

          <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-slate-600">
            <Link href="/products" className="hover:text-indigo-600 transition-colors">
              Shop
            </Link>
            <Link href="/sellers" className="hover:text-indigo-600 transition-colors">
              Sellers
            </Link>
            {!user && (
              <Link href="/register?role=seller" className="hover:text-indigo-600 transition-colors">
                Sell on MarketSphere
              </Link>
            )}
          </nav>
        </div>

        <form onSubmit={handleSearch} className="hidden sm:flex flex-1 max-w-md relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products, brands, or categories..."
            aria-label="Search products"
            className="w-full h-9 pl-9 pr-4 rounded-lg border border-slate-300 bg-slate-50 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </form>

        <div className="flex items-center gap-3">
          {portalLink && (
            <Link
              href={portalLink.href}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-sm font-medium hover:bg-indigo-100 transition-colors"
            >
              <portalLink.icon className="h-4 w-4" />
              {portalLink.label}
            </Link>
          )}

          <Link
            href="/cart"
            className="relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label="Shopping cart"
          >
            <ShoppingCart className="h-5 w-5" />
            <span className="hidden sm:inline">Cart</span>
            {cartCount > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-600 px-1.5 text-xs font-semibold text-white">
                {cartCount}
              </span>
            )}
          </Link>

          {user ? (
            <div className="hidden md:flex items-center gap-2">
              <Link
                href="/account"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                <Package className="h-4 w-4" />
                <span>{user.fullName.split(" ")[0]}</span>
              </Link>
              <button
                type="button"
                onClick={() => void logout().then(() => router.push("/"))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-sm text-slate-600 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="hidden md:flex items-center gap-2">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                <User className="h-4 w-4" />
                Sign in
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
              >
                Register
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2 text-sm">
          <Link href="/products" onClick={() => setMobileOpen(false)} className="block py-1.5 font-medium text-slate-700">
            Shop All Products
          </Link>
          <Link href="/sellers" onClick={() => setMobileOpen(false)} className="block py-1.5 font-medium text-slate-700">
            Sellers
          </Link>
          {portalLink && (
            <Link href={portalLink.href} onClick={() => setMobileOpen(false)} className="block py-1.5 font-medium text-indigo-600">
              {portalLink.label}
            </Link>
          )}
          {user ? (
            <>
              <Link href="/account" onClick={() => setMobileOpen(false)} className="block py-1.5 font-medium text-slate-700">
                My Account & Orders
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void logout().then(() => router.push("/"));
                }}
                className="block py-1.5 font-medium text-rose-600"
              >
                Sign out
              </button>
            </>
          ) : (
            <div className="flex gap-3 pt-2">
              <Link href="/login" onClick={() => setMobileOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 font-medium">
                Sign in
              </Link>
              <Link href="/register" onClick={() => setMobileOpen(false)} className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-medium">
                Register
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
