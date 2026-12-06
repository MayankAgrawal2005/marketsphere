import React from "react";
import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white mt-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 text-sm">
          <div>
            <div className="flex items-center gap-2 font-bold text-lg text-slate-900">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white text-xs font-bold">
                M
              </span>
              MarketSphere
            </div>
            <p className="mt-2 text-slate-600">
              Curated multi-vendor marketplace with verified sellers, transparent pricing, and reliable delivery across India.
            </p>
          </div>
          <div>
            <h4 className="font-semibold text-slate-900 mb-3">Marketplace</h4>
            <ul className="space-y-2 text-slate-600">
              <li><Link href="/products" className="hover:text-indigo-600">Browse Products</Link></li>
              <li><Link href="/sellers" className="hover:text-indigo-600">Verified Sellers</Link></li>
              <li><Link href="/cart" className="hover:text-indigo-600">Shopping Cart</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-slate-900 mb-3">Customer Care</h4>
            <ul className="space-y-2 text-slate-600">
              <li><Link href="/account" className="hover:text-indigo-600">Track Orders</Link></li>
              <li><Link href="/account/returns" className="hover:text-indigo-600">Returns & Refunds</Link></li>
              <li><Link href="/account/support" className="hover:text-indigo-600">Help & Support</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-slate-900 mb-3">Sell With Us</h4>
            <ul className="space-y-2 text-slate-600">
              <li><Link href="/register?role=seller" className="hover:text-indigo-600">Become a Seller</Link></li>
              <li><Link href="/seller" className="hover:text-indigo-600">Seller Portal</Link></li>
            </ul>
          </div>
        </div>
        <div className="mt-8 pt-6 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center text-xs text-slate-500 gap-2">
          <p>© {new Date().getFullYear()} MarketSphere Commerce. All prices in INR.</p>
          <p>Educational marketplace sandbox — test payments only.</p>
        </div>
      </div>
    </footer>
  );
}
