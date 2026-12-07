import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ShopMarket — Inventory & Reconciliation",
  description: "Stock, sales, expenses and bank-evidence reconciliation for Nigerian businesses.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-NG">
      <body>{children}</body>
    </html>
  );
}
