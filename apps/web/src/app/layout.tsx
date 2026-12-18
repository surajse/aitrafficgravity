import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./globals.css";

export const metadata: Metadata = {
  title: "AI Traffic Gravity — Agentic Web Telemetry & Dark-AI Attribution",
  description:
    "Open-source edge bot telemetry, Dark-AI attribution, and free AI readiness auditor. Built for Vercel/Next.js, Node.js, and non-Cloudflare origins.",
  openGraph: {
    title: "AI Traffic Gravity",
    description:
      "See every verified AI crawler, attribute Dark-AI revenue via atg_ref, and audit your site's agent readiness in seconds.",
    url: "https://aitrafficgravity.com",
    siteName: "AI Traffic Gravity",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[var(--bg)] text-[var(--text)] antialiased">{children}</body>
    </html>
  );
}
