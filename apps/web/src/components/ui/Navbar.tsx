"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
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
  Bell,
  ChevronDown,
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
  const [catOpen, setCatOpen] = useState(false);

  const isCustomerOrGuest = !user || user.role === "CUSTOMER";

  const { data: catData } = useQuery({
    queryKey: ["categories"],
    queryFn: () =>
      apiRequest<{ categories: { id: string; name: string; slug: string }[] }>("/categories"),
    staleTime: 60_000,
  });

  const { data: cartData } = useQuery({
    queryKey: ["cart"],
    queryFn: () => apiRequest<{ items: { quantity: number }[] }>("/cart"),
    enabled: isCustomerOrGuest,
    staleTime: 10_000,
  });

  const { data: notifData } = useQuery({
    queryKey: ["notifications", "me"],
    queryFn: () =>
      apiRequest<{ notifications: { id: string; readAt: string | null }[] }>(
        "/users/me/notifications"
      ),
    enabled: !!user && user.role === "CUSTOMER",
  });

  const cartCount = isCustomerOrGuest
    ? (cartData?.items ?? []).reduce((s, i) => s + i.quantity, 0)
    : 0;
  const unreadCount = (notifData?.notifications ?? []).filter((n) => !n.readAt).length;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = search.trim();
    router.push(q ? `/products?search=${encodeURIComponent(q)}` : "/products");
  };

  const portalLink =
    user?.role === "SELLER"
      ? { href: "/seller", label: "Seller Center", icon: Store }
      : user?.role === "WAREHOUSE_OPERATOR"
      ? { href: "/warehouse", label: "Warehouse Workspace", icon: Warehouse }
      : user?.role === "SUPPORT_AGENT"
      ? { href: "/support", label: "Support Workspace", icon: Headphones }
      : user?.role === "MARKETPLACE_ADMIN"
      ? { href: "/admin", label: "Admin Console", icon: ShieldCheck }
      : null;

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2E8F0] ms-glass">
      <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-7">
          <Link
            href="/"
            className="flex items-center gap-2.5 font-heading font-bold text-[20px] text-[#101828] tracking-tight"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-gradient-to-br from-[#5B45F5] to-[#4338CA] text-white text-sm font-extrabold shadow-xs">
              M
            </span>
            <span>MarketSphere</span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-[14.5px] font-medium text-[#344054]">
            <Link href="/products" className="hover:text-[#5B45F5] transition-colors">
              Shop
            </Link>
            <div className="relative" onMouseLeave={() => setCatOpen(false)}>
              <button
                type="button"
                onClick={() => setCatOpen((v) => !v)}
                className="inline-flex items-center gap-1 hover:text-[#5B45F5] transition-colors cursor-pointer"
              >
                Categories
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    catOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              <AnimatePresence>
                {catOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.16 }}
                    className="absolute left-0 mt-2.5 w-60 rounded-[16px] border border-[#E2E8F0] bg-white p-2 shadow-[0_14px_32px_-8px_rgba(16,24,40,0.14)] z-50"
                  >
                    {(catData?.categories ?? []).map((c) => (
                      <Link
                        key={c.id}
                        href={`/products?category=${c.slug}`}
                        onClick={() => setCatOpen(false)}
                        className="block rounded-[10px] px-3.5 py-2 text-[14px] text-[#344054] hover:bg-[#EEF0FF] hover:text-[#4338CA] transition-colors"
                      >
                        {c.name}
                      </Link>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <Link href="/sellers" className="hover:text-[#5B45F5] transition-colors">
              Sellers
            </Link>
            {!user && (
              <Link
                href="/register?role=seller"
                className="hover:text-[#5B45F5] transition-colors"
              >
                Sell on MarketSphere
              </Link>
            )}
          </nav>
        </div>

        <form onSubmit={handleSearch} className="hidden sm:flex flex-1 max-w-md relative">
          <Search className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products, brands, or categories..."
            aria-label="Search products"
            className="w-full h-10 pl-10 pr-4 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] text-[14.5px] text-[#101828] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#5B45F5]/25 focus:border-[#5B45F5] transition-all"
          />
        </form>

        <div className="flex items-center gap-2">
          {portalLink && (
            <Link
              href={portalLink.href}
              className="hidden md:inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] bg-[#5B45F5] text-white text-[14px] font-semibold hover:bg-[#4338CA] transition-colors shadow-xs"
            >
              <portalLink.icon className="h-4 w-4" />
              {portalLink.label}
            </Link>
          )}

          {isCustomerOrGuest && (
            <Link
              href="/cart"
              className="relative inline-flex items-center gap-2 px-3 py-2 rounded-[10px] text-[14.5px] font-medium text-[#344054] hover:bg-slate-100 transition-colors"
              aria-label="Shopping cart"
            >
              <ShoppingCart className="h-5 w-5" />
              <span className="hidden sm:inline">Cart</span>
              {cartCount > 0 && (
                <motion.span
                  key={cartCount}
                  initial={{ scale: 0.75 }}
                  animate={{ scale: 1 }}
                  className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#5B45F5] px-1.5 text-[11px] font-bold text-white ms-num"
                >
                  {cartCount}
                </motion.span>
              )}
            </Link>
          )}

          {user ? (
            <div className="hidden md:flex items-center gap-1.5">
              {user.role === "CUSTOMER" && (
                <>
                  <Link
                    href="/account/notifications"
                    className="relative p-2.5 rounded-[10px] text-[#64748B] hover:text-[#101828] hover:bg-slate-100 transition-colors"
                    title="Notifications"
                  >
                    <Bell className="h-[18px] w-[18px]" />
                    {unreadCount > 0 && (
                      <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#5B45F5] ring-2 ring-white" />
                    )}
                  </Link>
                  <Link
                    href="/account"
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-[10px] text-[14.5px] font-medium text-[#344054] hover:bg-slate-100 transition-colors"
                  >
                    <Package className="h-4 w-4 text-[#5B45F5]" />
                    <span>Orders & Account</span>
                  </Link>
                </>
              )}
              <button
                type="button"
                onClick={() => void logout().then(() => router.push("/"))}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-[10px] text-[14px] text-[#64748B] hover:text-[#DC2626] hover:bg-rose-50 transition-colors cursor-pointer"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="hidden md:flex items-center gap-2">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] text-[14px] font-medium text-[#344054] hover:bg-slate-100 transition-colors"
              >
                <User className="h-4 w-4" />
                Sign in
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center px-4 py-2 rounded-[10px] bg-[#5B45F5] text-white text-[14px] font-semibold hover:bg-[#4338CA] transition-colors shadow-xs"
              >
                Register
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="md:hidden p-2 rounded-[10px] text-[#344054] hover:bg-slate-100 transition-colors"
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="md:hidden overflow-hidden border-t border-[#E2E8F0] bg-white px-4 py-4 space-y-2.5 text-[15px]"
          >
            <form onSubmit={handleSearch} className="relative pb-2">
              <Search className="h-4 w-4 text-[#64748B] absolute left-3.5 top-3" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products..."
                className="w-full h-10 pl-10 pr-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-[14.5px]"
              />
            </form>
            <Link
              href="/products"
              onClick={() => setMobileOpen(false)}
              className="block py-2 font-medium text-[#344054]"
            >
              Shop All Products
            </Link>
            <Link
              href="/sellers"
              onClick={() => setMobileOpen(false)}
              className="block py-2 font-medium text-[#344054]"
            >
              Verified Sellers
            </Link>
            {portalLink && (
              <Link
                href={portalLink.href}
                onClick={() => setMobileOpen(false)}
                className="block py-2 font-semibold text-[#5B45F5]"
              >
                {portalLink.label}
              </Link>
            )}
            {user ? (
              <>
                {user.role === "CUSTOMER" && (
                  <Link
                    href="/account"
                    onClick={() => setMobileOpen(false)}
                    className="block py-2 font-medium text-[#344054]"
                  >
                    My Account & Orders
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void logout().then(() => router.push("/"));
                  }}
                  className="block py-2 font-medium text-[#DC2626]"
                >
                  Sign out
                </button>
              </>
            ) : (
              <div className="flex gap-3 pt-2">
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 text-center px-4 py-2.5 rounded-[10px] border border-[#E2E8F0] font-semibold"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 text-center px-4 py-2.5 rounded-[10px] bg-[#5B45F5] text-white font-semibold"
                >
                  Register
                </Link>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
