import React from "react";
import Link from "next/link";
import { ShieldCheck, Truck, CreditCard } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-[#E2E8F0] bg-white mt-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-10 mb-10 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-3.5 rounded-[14px] bg-[#F8FAFC] p-4 border border-[#E2E8F0]/80">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#EEF0FF] text-[#5B45F5]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="font-heading text-[14.5px] font-semibold text-[#101828]">
                Verified Sellers
              </p>
              <p className="text-[13px] text-[#64748B]">Every store reviewed before listing</p>
            </div>
          </div>
          <div className="flex items-center gap-3.5 rounded-[14px] bg-[#F8FAFC] p-4 border border-[#E2E8F0]/80">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#EEF0FF] text-[#5B45F5]">
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <p className="font-heading text-[14.5px] font-semibold text-[#101828]">
                Warehouse Fulfillment
              </p>
              <p className="text-[13px] text-[#64748B]">Tracked dispatch across Indian hubs</p>
            </div>
          </div>
          <div className="flex items-center gap-3.5 rounded-[14px] bg-[#F8FAFC] p-4 border border-[#E2E8F0]/80">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#EEF0FF] text-[#5B45F5]">
              <CreditCard className="h-5 w-5" />
            </div>
            <div>
              <p className="font-heading text-[14.5px] font-semibold text-[#101828]">
                Protected Payments
              </p>
              <p className="text-[13px] text-[#64748B]">Transparent INR pricing & refunds</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 text-[14.5px]">
          <div>
            <div className="flex items-center gap-2.5 font-heading font-bold text-lg text-[#101828]">
              <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-gradient-to-br from-[#5B45F5] to-[#4338CA] text-white text-xs font-extrabold">
                M
              </span>
              MarketSphere
            </div>
            <p className="mt-3 text-[14px] text-[#64748B] leading-relaxed">
              Curated multi-vendor marketplace with verified Indian sellers, real-time inventory reservations, and reliable fulfillment.
            </p>
          </div>
          <div>
            <h4 className="font-heading font-semibold text-[#101828] mb-3.5">Marketplace</h4>
            <ul className="space-y-2.5 text-[#64748B]">
              <li>
                <Link href="/products" className="hover:text-[#5B45F5] transition-colors">
                  Browse Products
                </Link>
              </li>
              <li>
                <Link href="/sellers" className="hover:text-[#5B45F5] transition-colors">
                  Verified Sellers
                </Link>
              </li>
              <li>
                <Link href="/cart" className="hover:text-[#5B45F5] transition-colors">
                  Shopping Cart
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="font-heading font-semibold text-[#101828] mb-3.5">Customer Care</h4>
            <ul className="space-y-2.5 text-[#64748B]">
              <li>
                <Link href="/account" className="hover:text-[#5B45F5] transition-colors">
                  Track Orders
                </Link>
              </li>
              <li>
                <Link href="/account/returns" className="hover:text-[#5B45F5] transition-colors">
                  Returns & Refunds
                </Link>
              </li>
              <li>
                <Link href="/account/support" className="hover:text-[#5B45F5] transition-colors">
                  Help & Support
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="font-heading font-semibold text-[#101828] mb-3.5">Sell With Us</h4>
            <ul className="space-y-2.5 text-[#64748B]">
              <li>
                <Link
                  href="/register?role=seller"
                  className="hover:text-[#5B45F5] transition-colors"
                >
                  Become a Seller
                </Link>
              </li>
              <li>
                <Link href="/seller" className="hover:text-[#5B45F5] transition-colors">
                  Seller Center
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-[#E2E8F0] flex flex-col sm:flex-row justify-between items-center text-[13px] text-[#64748B] gap-2">
          <p>© {new Date().getFullYear()} MarketSphere Commerce. All prices in INR.</p>
          <p>Educational marketplace sandbox — test payments only.</p>
        </div>
      </div>
    </footer>
  );
}
