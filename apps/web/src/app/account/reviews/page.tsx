"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { formatISTDate } from "@marketsphere/shared";
import { apiRequest } from "@/lib/api";
import { PortalShell, ACCOUNT_NAV } from "@/components/ui/PortalShell";

export default function CustomerReviewsPage() {
  const { data } = useQuery({
    queryKey: ["reviews", "my"],
    queryFn: () =>
      apiRequest<{
        reviews: {
          id: string;
          rating: number;
          comment: string;
          createdAt: string;
          product: { name: string; slug: string };
        }[];
      }>("/reviews/my"),
  });

  return (
    <PortalShell title="My Reviews" allowedRoles={["CUSTOMER"]} navItems={ACCOUNT_NAV}>
      <div className="space-y-3">
        {(data?.reviews.length ?? 0) === 0 ? (
          <div className="rounded-2xl bg-white p-8 border border-slate-200 text-sm text-slate-600">
            You have not submitted any product reviews yet. You can review delivered items from Order Details.
          </div>
        ) : (
          data!.reviews.map((r) => (
            <div key={r.id} className="rounded-2xl bg-white p-5 border border-slate-200 space-y-2">
              <div className="flex justify-between items-center">
                <Link href={`/products/${r.product.slug}`} className="font-bold text-indigo-600 hover:underline">
                  {r.product.name}
                </Link>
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
            </div>
          ))
        )}
      </div>
    </PortalShell>
  );
}
