import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/ui/Providers";
import { AppShell } from "@/components/ui/AppShell";

export const metadata: Metadata = {
  title: "MarketSphere — Multi-Vendor Marketplace",
  description: "Shop curated products from verified Indian sellers with reliable delivery.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 font-sans">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
