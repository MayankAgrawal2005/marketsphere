"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Bell, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import type { UserRole } from "@marketsphere/shared";
import { useAuth } from "@/lib/auth-context";
import { apiRequest } from "@/lib/api";
import { Badge } from "./Badge";
import { Button } from "./Button";

export interface PortalNavItem {
  href: string;
  label: string;
  group?: string;
}

export const ACCOUNT_NAV: PortalNavItem[] = [
  { href: "/account", label: "My Orders" },
  { href: "/account/addresses", label: "Saved Addresses" },
  { href: "/account/returns", label: "Returns & Refunds" },
  { href: "/account/reviews", label: "My Reviews" },
  { href: "/account/support", label: "Support Requests" },
  { href: "/account/notifications", label: "Notifications" },
  { href: "/account/profile", label: "Profile & Security" },
];

export const SELLER_NAV: PortalNavItem[] = [
  { href: "/seller", label: "Overview", group: "Dashboard" },
  { href: "/seller/products", label: "Products & SKUs", group: "Catalog" },
  { href: "/seller/imports", label: "Bulk CSV Import", group: "Catalog" },
  { href: "/seller/inventory", label: "Inventory", group: "Supply" },
  { href: "/seller/shipments", label: "Stock Shipments", group: "Supply" },
  { href: "/seller/orders", label: "Orders", group: "Sales" },
  { href: "/seller/promotions", label: "Promotions", group: "Sales" },
  { href: "/seller/returns", label: "Returns", group: "Sales" },
  { href: "/seller/reviews", label: "Reviews", group: "Sales" },
  { href: "/seller/settlements", label: "Commissions & Settlements", group: "Finance" },
  { href: "/seller/settings", label: "Store Settings", group: "Account" },
];

export const WAREHOUSE_NAV: PortalNavItem[] = [
  { href: "/warehouse", label: "Overview" },
  { href: "/warehouse/inbound", label: "Incoming Stock" },
  { href: "/warehouse/inventory", label: "Inventory & Receipts" },
  { href: "/warehouse/fulfillment", label: "Fulfillment & Shipments" },
  { href: "/warehouse/returns", label: "Return Inspection" },
  { href: "/warehouse/movements", label: "Stock Movement History" },
];

export const SUPPORT_NAV: PortalNavItem[] = [
  { href: "/support", label: "Tickets & Returns" },
];

export const ADMIN_NAV: PortalNavItem[] = [
  { href: "/admin", label: "Overview", group: "Platform" },
  { href: "/admin/sellers", label: "Sellers & Applications", group: "Directory" },
  { href: "/admin/customers", label: "Customers", group: "Directory" },
  { href: "/admin/staff", label: "Staff Management", group: "Directory" },
  { href: "/admin/categories", label: "Categories", group: "Catalog" },
  { href: "/admin/products", label: "Product Moderation", group: "Catalog" },
  { href: "/admin/warehouses", label: "Warehouses", group: "Operations" },
  { href: "/admin/orders", label: "Orders & Payments", group: "Operations" },
  { href: "/admin/promotions", label: "Promotions", group: "Operations" },
  { href: "/admin/settlements", label: "Commissions & Settlements", group: "Finance" },
  { href: "/admin/audit", label: "Audit History", group: "Governance" },
];

export function getRoleHomePath(role: UserRole | undefined): string {
  switch (role) {
    case "SELLER":
      return "/seller";
    case "WAREHOUSE_OPERATOR":
      return "/warehouse";
    case "SUPPORT_AGENT":
      return "/support";
    case "MARKETPLACE_ADMIN":
      return "/admin";
    default:
      return "/";
  }
}

export function PortalShell({
  title,
  subtitle,
  allowedRoles,
  navItems,
  children,
}: {
  title: string;
  subtitle?: string;
  allowedRoles?: UserRole[];
  navItems: PortalNavItem[];
  children: React.ReactNode;
}) {
  const { user, isLoading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);

  const isOperational = user && user.role !== "CUSTOMER";

  const { data: notifData } = useQuery({
    queryKey: ["notifications", "me"],
    queryFn: () => apiRequest<{ notifications: { id: string; readAt: string | null }[] }>("/users/me/notifications"),
    enabled: !!user,
  });
  const unreadCount = (notifData?.notifications ?? []).filter((n) => !n.readAt).length;

  if (isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-12 text-sm text-slate-500">
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Sign in required</h1>
        <p className="text-sm text-slate-600">Please sign in to access this workspace.</p>
        <Link href="/login">
          <Button>Sign In</Button>
        </Link>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Access Restricted</h1>
        <p className="text-sm text-slate-600">
          Your account role does not have permission to view this portal.
        </p>
        <Link href={getRoleHomePath(user.role)}>
          <Button variant="outline">Go to Your Workspace</Button>
        </Link>
      </div>
    );
  }

  // Customer account layout keeps the storefront header/footer and uses clean side nav
  if (!isOperational) {
    return (
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          {subtitle && <p className="text-sm text-slate-600 mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex flex-col lg:flex-row gap-6">
          <aside className="lg:w-60 shrink-0">
            <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
              {navItems.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${
                      active
                        ? "bg-indigo-600 text-white"
                        : "text-slate-700 hover:bg-white hover:text-indigo-600"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </aside>
          <div className="flex-1 min-w-0">{children}</div>
        </div>
      </div>
    );
  }

  const brandLabel =
    user.role === "SELLER"
      ? "Seller Center"
      : user.role === "WAREHOUSE_OPERATOR"
      ? "Warehouse Workspace"
      : user.role === "SUPPORT_AGENT"
      ? "Support Workspace"
      : "Admin Console";

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r border-slate-200 bg-white transition-all duration-200 ${
          collapsed ? "w-18" : "w-64"
        }`}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200">
          {!collapsed && (
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white text-xs font-bold">
                M
              </span>
              <span className="text-sm">{brandLabel}</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                className={`block rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-indigo-600 text-white"
                    : "text-slate-700 hover:bg-slate-100 hover:text-indigo-600"
                }`}
              >
                {collapsed ? item.label.slice(0, 2).toUpperCase() : item.label}
              </Link>
            );
          })}
        </nav>

        {!collapsed && (
          <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
            <p className="font-semibold text-slate-800 truncate">{user.fullName}</p>
            <p className="truncate">{user.email}</p>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileNav && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileNav(false)} />
          <div className="relative z-10 w-64 bg-white h-full p-4 space-y-2 overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <span className="font-bold text-sm text-slate-900">{brandLabel}</span>
              <button type="button" onClick={() => setMobileNav(false)} className="p-1">
                <X className="h-4 w-4" />
              </button>
            </div>
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileNav(false)}
                className={`block rounded-xl px-3 py-2 text-sm font-medium ${
                  pathname === item.href ? "bg-indigo-600 text-white" : "text-slate-700"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNav(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-slate-900 truncate">{title}</h1>
              {subtitle && <p className="text-xs text-slate-500 truncate hidden sm:block">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user.role === "SELLER" && user.seller && (
              <div className="hidden sm:flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-700">{user.seller.storeName}</span>
                <Badge status={user.seller.status}>{user.seller.status}</Badge>
              </div>
            )}

            {user.role === "WAREHOUSE_OPERATOR" &&
              user.warehouseAssignments?.map((a) => (
                <Badge key={a.warehouse.id} tone="info">
                  {a.warehouse.code}
                </Badge>
              ))}

            <span className="relative p-2 rounded-lg text-slate-600" title="Notifications">
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-indigo-600" />
              )}
            </span>

            <Button
              variant="outline"
              size="sm"
              onClick={() => void logout().then(() => router.push("/login"))}
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
