"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import type { UserRole } from "@marketsphere/shared";
import { Button } from "./Button";

export interface PortalNavItem {
  href: string;
  label: string;
}

export const ACCOUNT_NAV: PortalNavItem[] = [
  { href: "/account", label: "My Orders" },
  { href: "/account/returns", label: "Returns & Refunds" },
  { href: "/account/support", label: "Support Requests" },
];

export const SELLER_NAV: PortalNavItem[] = [
  { href: "/seller", label: "Overview" },
  { href: "/seller/products", label: "Products & SKUs" },
  { href: "/seller/imports", label: "Bulk CSV Import" },
  { href: "/seller/orders", label: "Orders" },
  { href: "/seller/settlements", label: "Commissions & Settlements" },
];

export const WAREHOUSE_NAV: PortalNavItem[] = [
  { href: "/warehouse", label: "Fulfillment & Shipments" },
  { href: "/warehouse/inventory", label: "Inventory & Receipts" },
];

export const SUPPORT_NAV: PortalNavItem[] = [
  { href: "/support", label: "Tickets & Returns" },
];

export const ADMIN_NAV: PortalNavItem[] = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/sellers", label: "Sellers & Applications" },
  { href: "/admin/settlements", label: "Commissions & Settlements" },
];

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
  const { user, isLoading } = useAuth();
  const pathname = usePathname();

  if (isLoading) {
    return <div className="mx-auto max-w-7xl px-4 py-12 text-sm text-slate-500">Loading workspace...</div>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Sign in required</h1>
        <p className="text-sm text-slate-600">Please sign in to access this page.</p>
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
        <Link href="/">
          <Button variant="outline">Return to Storefront</Button>
        </Link>
      </div>
    );
  }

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
