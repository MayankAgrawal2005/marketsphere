"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  Bell,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  LayoutDashboard,
  Package,
  Upload,
  Boxes,
  Truck,
  ShoppingBag,
  Tag,
  RotateCcw,
  Star,
  Wallet,
  Settings,
  ClipboardList,
  History,
  Headphones,
  Store,
  Users,
  UserCog,
  FolderTree,
  ShieldAlert,
  Warehouse,
  FileSearch,
  MapPin,
  User,
} from "lucide-react";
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
  { href: "/warehouse", label: "Overview", group: "Operations" },
  { href: "/warehouse/inbound", label: "Incoming Stock", group: "Operations" },
  { href: "/warehouse/inventory", label: "Inventory & Receipts", group: "Operations" },
  { href: "/warehouse/fulfillment", label: "Fulfillment & Shipments", group: "Dispatch" },
  { href: "/warehouse/returns", label: "Return Inspection", group: "Dispatch" },
  { href: "/warehouse/movements", label: "Stock Movement History", group: "Audit" },
];

export const SUPPORT_NAV: PortalNavItem[] = [
  { href: "/support", label: "Support Workspace", group: "Case Management" },
];

export const ADMIN_NAV: PortalNavItem[] = [
  { href: "/admin", label: "Overview", group: "Marketplace" },
  { href: "/admin/sellers", label: "Sellers & Applications", group: "Marketplace" },
  { href: "/admin/customers", label: "Customers", group: "Marketplace" },
  { href: "/admin/products", label: "Product Moderation", group: "Marketplace" },
  { href: "/admin/categories", label: "Categories", group: "Marketplace" },
  { href: "/admin/staff", label: "Staff Management", group: "Operations" },
  { href: "/admin/warehouses", label: "Warehouses", group: "Operations" },
  { href: "/admin/orders", label: "Orders & Payments", group: "Operations" },
  { href: "/admin/promotions", label: "Promotions", group: "Finance" },
  { href: "/admin/settlements", label: "Commissions & Settlements", group: "Finance" },
  { href: "/admin/audit", label: "Audit History", group: "Administration" },
];

function getNavIcon(href: string) {
  if (href === "/seller" || href === "/warehouse" || href === "/admin") return LayoutDashboard;
  if (href === "/support") return Headphones;
  if (href === "/account") return ShoppingBag;
  if (href.includes("/addresses")) return MapPin;
  if (href.includes("/notifications")) return Bell;
  if (href.includes("/profile")) return User;
  if (href.includes("/support")) return Headphones;
  if (href.includes("/imports")) return Upload;
  if (href.includes("/products")) return Package;
  if (href.includes("/inventory")) return Boxes;
  if (href.includes("/shipments") || href.includes("/inbound")) return Truck;
  if (href.includes("/fulfillment")) return ClipboardList;
  if (href.includes("/movements")) return History;
  if (href.includes("/orders")) return ShoppingBag;
  if (href.includes("/promotions")) return Tag;
  if (href.includes("/returns")) return RotateCcw;
  if (href.includes("/reviews")) return Star;
  if (href.includes("/settlements")) return Wallet;
  if (href.includes("/settings")) return Settings;
  if (href.includes("/sellers")) return Store;
  if (href.includes("/customers")) return Users;
  if (href.includes("/staff")) return UserCog;
  if (href.includes("/categories")) return FolderTree;
  if (href.includes("/warehouses")) return Warehouse;
  if (href.includes("/audit")) return FileSearch;
  return ShieldAlert;
}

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
  const [notifOpen, setNotifOpen] = useState(false);

  const isOperational = user && user.role !== "CUSTOMER";

  const { data: notifData } = useQuery({
    queryKey: ["notifications", "me"],
    queryFn: () =>
      apiRequest<{
        notifications: { id: string; title?: string; message?: string; readAt: string | null; createdAt?: string }[];
      }>("/users/me/notifications"),
    enabled: !!user,
  });
  const notifications = notifData?.notifications ?? [];
  const unreadCount = notifications.filter((n) => !n.readAt).length;

  if (isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-12 space-y-4">
        <div className="ms-shimmer h-8 w-56 rounded-[10px]" />
        <div className="ms-shimmer h-40 w-full rounded-[16px]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center space-y-4">
        <div className="ms-card p-8 space-y-4">
          <h1 className="font-heading text-2xl font-bold text-[#101828]">Sign in required</h1>
          <p className="text-[15px] text-[#64748B]">Please sign in to access this workspace.</p>
          <Link href="/login" className="inline-block pt-1">
            <Button size="lg">Sign In</Button>
          </Link>
        </div>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <div className="ms-card p-8 space-y-4">
          <h1 className="font-heading text-2xl font-bold text-[#101828]">Access Restricted</h1>
          <p className="text-[15px] text-[#64748B]">
            Your account role does not have permission to view this portal.
          </p>
          <Link href={getRoleHomePath(user.role)} className="inline-block pt-1">
            <Button variant="outline">Go to Your Workspace</Button>
          </Link>
        </div>
      </div>
    );
  }

  // Customer account layout keeps the storefront header/footer and uses clean icon side nav
  if (!isOperational) {
    return (
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="font-heading text-[28px] sm:text-[32px] font-bold text-[#101828]">
              {title}
            </h1>
            {subtitle && <p className="text-[15px] text-[#64748B] mt-1">{subtitle}</p>}
          </div>
          <div className="text-[13.5px] text-[#64748B]">
            Signed in as <span className="font-semibold text-[#101828]">{user.fullName}</span>
          </div>
        </div>
        <div className="flex flex-col lg:flex-row gap-7">
          <aside className="lg:w-64 shrink-0">
            <nav className="ms-card p-2 flex lg:flex-col gap-1 overflow-x-auto">
              {navItems.map((item) => {
                const active = pathname === item.href;
                const Icon = getNavIcon(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] text-[14.5px] font-medium whitespace-nowrap transition-all ${
                      active
                        ? "bg-[#5B45F5] text-white shadow-xs"
                        : "text-[#344054] hover:bg-[#F5F7FB] hover:text-[#5B45F5]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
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

  // Group nav items cleanly
  const renderNavList = (onItemClick?: () => void, isCollapsed = false) => {
    let lastGroup: string | undefined;
    return navItems.map((item) => {
      const active = pathname === item.href;
      const Icon = getNavIcon(item.href);
      const showGroup = !isCollapsed && item.group && item.group !== lastGroup;
      if (item.group) lastGroup = item.group;

      return (
        <React.Fragment key={item.href}>
          {showGroup && (
            <p className="px-3 pt-4 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              {item.group}
            </p>
          )}
          <Link
            href={item.href}
            onClick={onItemClick}
            title={isCollapsed ? item.label : undefined}
            className={`group flex items-center ${
              isCollapsed ? "justify-center px-2" : "gap-3 px-3"
            } py-2.5 rounded-[10px] text-[14.5px] font-medium transition-all duration-150 ${
              active
                ? "bg-[#5B45F5] text-white shadow-[0_2px_8px_rgba(91,69,245,0.28)]"
                : "text-[#344054] hover:bg-[#EEF0FF]/70 hover:text-[#4338CA]"
            }`}
          >
            <Icon
              className={`h-[18px] w-[18px] shrink-0 transition-transform duration-150 ${
                active ? "text-white" : "text-[#64748B] group-hover:text-[#5B45F5]"
              }`}
            />
            {!isCollapsed && <span className="truncate">{item.label}</span>}
          </Link>
        </React.Fragment>
      );
    });
  };

  return (
    <div className="min-h-screen flex bg-[#F5F7FB]">
      {/* Desktop Collapsible Sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 76 : 260 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="hidden lg:flex flex-col shrink-0 border-r border-[#E2E8F0] bg-white sticky top-0 h-screen"
      >
        <div className="h-[68px] flex items-center justify-between px-4 border-b border-[#E2E8F0]">
          {!collapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-[#5B45F5] to-[#4338CA] text-white text-xs font-extrabold shadow-xs">
                M
              </span>
              <div className="min-w-0">
                <p className="font-heading text-[14px] font-bold text-[#101828] truncate">
                  MarketSphere
                </p>
                <p className="text-[11.5px] font-medium text-[#5B45F5] truncate">{brandLabel}</p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className={`p-2 rounded-[10px] text-[#64748B] hover:text-[#101828] hover:bg-slate-100 transition-colors cursor-pointer ${
              collapsed ? "mx-auto" : ""
            }`}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
          {renderNavList(undefined, collapsed)}
        </nav>

        {!collapsed && (
          <div className="p-4 border-t border-[#E2E8F0] bg-[#F8FAFC]">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EEF0FF] text-[#5B45F5] font-heading font-bold text-sm">
                {user.fullName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-[#101828] truncate">
                  {user.fullName}
                </p>
                <p className="text-[12px] text-[#64748B] truncate">{user.email}</p>
              </div>
            </div>
          </div>
        )}
      </motion.aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileNav && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#101828]/40 backdrop-blur-[2px]"
              onClick={() => setMobileNav(false)}
            />
            <motion.div
              initial={{ x: -270 }}
              animate={{ x: 0 }}
              exit={{ x: -270 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-[264px] bg-white h-full p-4 space-y-1 overflow-y-auto shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 mb-2 border-b border-[#E2E8F0]">
                <span className="font-heading font-bold text-[15px] text-[#101828]">
                  {brandLabel}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileNav(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {renderNavList(() => setMobileNav(false), false)}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-[68px] ms-glass border-b border-[#E2E8F0] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNav(true)}
              className="lg:hidden p-2 rounded-[10px] text-[#344054] hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-heading text-[20px] sm:text-[22px] font-bold text-[#101828] truncate leading-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="text-[13px] text-[#64748B] truncate hidden sm:block">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user.role === "SELLER" && user.seller && (
              <div className="hidden sm:flex items-center gap-2 pr-1">
                <span className="text-[13.5px] font-semibold text-[#101828]">
                  {user.seller.storeName}
                </span>
                <Badge status={user.seller.status}>{user.seller.status}</Badge>
              </div>
            )}

            {user.role === "WAREHOUSE_OPERATOR" &&
              user.warehouseAssignments?.map((a) => (
                <Badge key={a.warehouse.id} tone="info">
                  {a.warehouse.code}
                </Badge>
              ))}

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 rounded-[10px] text-[#64748B] hover:text-[#101828] hover:bg-slate-100 transition-colors cursor-pointer"
                title="Notifications"
                aria-label="Notifications"
              >
                <Bell className="h-[18px] w-[18px]" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#5B45F5] ring-2 ring-white" />
                )}
              </button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.16 }}
                    className="absolute right-0 mt-2 w-80 rounded-[16px] border border-[#E2E8F0] bg-white p-3 shadow-[0_16px_36px_-8px_rgba(16,24,40,0.16)] z-50"
                  >
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E2E8F0]">
                      <span className="font-heading text-[14px] font-semibold text-[#101828]">
                        Notifications
                      </span>
                      <span className="text-[12px] text-[#64748B] ms-num">
                        {unreadCount} unread
                      </span>
                    </div>
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-[13px] text-[#64748B]">
                        No recent notifications.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-64 overflow-y-auto">
                        {notifications.slice(0, 5).map((n) => (
                          <div
                            key={n.id}
                            className={`rounded-[10px] p-2.5 text-[13px] ${
                              !n.readAt ? "bg-[#EEF0FF]/60" : "bg-[#F8FAFC]"
                            }`}
                          >
                            <p className="font-semibold text-[#101828]">
                              {n.title ?? "Workspace update"}
                            </p>
                            {n.message && (
                              <p className="text-[#64748B] line-clamp-2 mt-0.5">{n.message}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => void logout().then(() => router.push("/login"))}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
