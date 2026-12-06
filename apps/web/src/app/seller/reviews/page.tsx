"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { formatISTDate } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";

export default function SellerReviewsPage() {
  const { data } = useQuery({
    queryKey: ["seller", "reviews"],
    queryFn: () =>
      apiRequest<{
        reviews: {
          id: string;
          rating: number;
          title?: string | null;
          comment: string;
          createdAt: string;
          product: { name: string };
          customer: { fullName: string };
        }[];
      }>("/reviews/seller"),
  });

  return (
    <PortalShell title="Customer Reviews" allowedRoles={["SELLER"]} navItems={SELLER_NAV}>
      <div className="space-y-3">
        {(data?.reviews.length ?? 0) === 0 ? (
          <div className="rounded-2xl bg-white p-8 border border-slate-200 text-sm text-slate-600">
            No customer reviews yet.
          </div>
        ) : (
          data!.reviews.map((r) => (
            <div key={r.id} className="rounded-2xl bg-white p-5 border border-slate-200 space-y-2">
              <div className="flex justify-between items-center">
                <p className="font-bold text-slate-900">{r.product.name}</p>
                <span className="text-xs text-slate-500">{formatISTDate(r.createdAt)}</span>
              </div>
              <div className="flex items-center gap-1">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star
                    key={i}
                    className={`h-4 w-4 ${
                      i < r.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"
                    }`}
                  />
                ))}
              </div>
              <p className="text-sm text-slate-700">{r.comment}</p>
              <p className="text-xs text-slate-500">By {r.customer.fullName}</p>
            </div>
          ))
        )}
      </div>
    </PortalShell>
  );
}
