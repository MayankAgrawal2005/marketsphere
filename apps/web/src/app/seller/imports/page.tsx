"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Upload, CheckCircle2, AlertTriangle } from "lucide-react";
import { formatINR, formatISTDateTime } from "@marketsphere/shared";
import { API_ORIGIN, apiRequest } from "@/lib/api";
import { PortalShell, SELLER_NAV } from "@/components/ui/PortalShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

interface PreviewJob {
  id: string;
  filename: string;
  status: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  normalizedRows: {
    rowNumber: number;
    action: string;
    productName: string;
    sku: string;
    pricePaise: number;
  }[];
  errors: { rowNumber: number; sku: string; message: string }[];
}

interface HistoryJob {
  id: string;
  filename: string;
  status: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  createdProducts: number;
  updatedVariants: number;
  createdAt: string;
}

export default function SellerBulkImportsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [preview, setPreview] = useState<PreviewJob | null>(null);

  const { data: historyData } = useQuery({
    queryKey: ["seller", "imports"],
    queryFn: () => apiRequest<{ jobs: HistoryJob[] }>("/imports"),
  });

  const previewMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return apiRequest<{ job: PreviewJob }>("/imports/preview", {
        method: "POST",
        body: fd,
      });
    },
    onSuccess: (res) => {
      setPreview(res.job);
      void queryClient.invalidateQueries({ queryKey: ["seller", "imports"] });
      toast("CSV validated. Review the preview before confirming.", "info");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "CSV preview failed.", "error"),
  });

  const confirmMutation = useMutation({
    mutationFn: (jobId: string) =>
      apiRequest(`/imports/${jobId}/confirm`, { method: "POST" }),
    onSuccess: () => {
      setPreview(null);
      void queryClient.invalidateQueries({ queryKey: ["seller", "imports"] });
      void queryClient.invalidateQueries({ queryKey: ["seller", "products"] });
      toast("Bulk catalog import completed.", "success");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "Import failed.", "error"),
  });

  return (
    <PortalShell
      title="Bulk CSV Import"
      subtitle="Create products or update SKU prices via validated CSV upload"
      allowedRoles={["SELLER"]}
      navItems={SELLER_NAV}
    >
      <div className="space-y-6">
        <div className="rounded-2xl bg-white p-6 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-bold text-slate-900">Upload Catalog CSV</h2>
            <p className="text-xs text-slate-600">
              Supports <code>CREATE_PRODUCT</code> and <code>UPDATE_PRICE</code>. Stock quantities are managed in Warehouse Inventory.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <a
              href={`${API_ORIGIN}/api/v1/imports/template`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              Download Template
            </a>
            <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 cursor-pointer">
              <Upload className="h-4 w-4" />
              Select CSV File
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) previewMutation.mutate(file);
                }}
              />
            </label>
          </div>
        </div>

        {preview && (
          <div className="rounded-2xl bg-white p-6 border border-indigo-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900">Preview: {preview.filename}</h3>
                <p className="text-xs text-slate-600">
                  {preview.totalRows} rows · {preview.validRows} valid · {preview.errorRows} errors
                </p>
              </div>
              <div className="flex items-center gap-2">
                {preview.errorRows > 0 && (
                  <a
                    href={`${API_ORIGIN}/api/v1/imports/${preview.id}/errors.csv`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-300 text-xs font-medium text-rose-700"
                  >
                    <Download className="h-3.5 w-3.5" /> Error Report
                  </a>
                )}
                <Button
                  size="sm"
                  disabled={preview.validRows === 0}
                  loading={confirmMutation.isPending}
                  onClick={() => confirmMutation.mutate(preview.id)}
                >
                  <CheckCircle2 className="h-4 w-4" /> Confirm Import ({preview.validRows} rows)
                </Button>
              </div>
            </div>

            {preview.errors.length > 0 && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 space-y-1">
                <p className="font-semibold flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5" /> Validation Errors
                </p>
                {preview.errors.slice(0, 10).map((err, i) => (
                  <p key={i}>
                    Row {err.rowNumber} ({err.sku || "no SKU"}): {err.message}
                  </p>
                ))}
              </div>
            )}

            {preview.normalizedRows.length > 0 && (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">Action</th>
                      <th className="px-3 py-2">SKU</th>
                      <th className="px-3 py-2">Product</th>
                      <th className="px-3 py-2">Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.normalizedRows.slice(0, 20).map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="px-3 py-2">{r.rowNumber}</td>
                        <td className="px-3 py-2">{r.action}</td>
                        <td className="px-3 py-2 font-mono">{r.sku}</td>
                        <td className="px-3 py-2">{r.productName || "Price update"}</td>
                        <td className="px-3 py-2 font-semibold">{formatINR(r.pricePaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="space-y-3">
          <h3 className="font-bold text-slate-900">Import History</h3>
          {(historyData?.jobs ?? []).map((j) => (
            <div key={j.id} className="rounded-2xl bg-white p-4 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div>
                <p className="font-semibold text-slate-900">{j.filename}</p>
                <p className="text-xs text-slate-500">
                  {formatISTDateTime(j.createdAt)} · {j.createdProducts} created · {j.updatedVariants} price updates
                </p>
              </div>
              <Badge status={j.status === "COMPLETED" ? "COMPLETED" : "PENDING"}>{j.status}</Badge>
            </div>
          ))}
        </div>
      </div>
    </PortalShell>
  );
}
