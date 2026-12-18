"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

type TabId = "next" | "node";

const SNIPPETS: Record<TabId, { title: string; subtitle: string; code: string }> = {
  next: {
    title: "Next.js Edge",
    subtitle: "Stateless per-hit waitUntil() beacon · 1500ms timeout · fail-open · MIT",
    code: `// middleware.ts
import { createGravityEdgeMiddleware } from "@aitrafficgravity/collector-next";
import type { NextFetchEvent, NextRequest } from "next/server";
import { NextResponse } from "next/server";

const trackBot = createGravityEdgeMiddleware({
  apiKey: process.env.ATG_INGEST_KEY!,
});

export function middleware(req: NextRequest, event: NextFetchEvent) {
  trackBot(req, event);
  return NextResponse.next();
}`,
  },
  node: {
    title: "Node.js (Express / Hono)",
    subtitle: "25-event / 5s micro-batching · graceful SIGTERM flush · MIT",
    code: `// server.ts
import express from "express";
import { createNodeMiddleware } from "@aitrafficgravity/collector-node";

const app = express();
app.use(
  createNodeMiddleware({
    apiKey: process.env.ATG_INGEST_KEY!,
    autoRegisterSigterm: true,
  }),
);`,
  },
};

export function InstallTabs() {
  const [active, setActive] = useState<TabId>("next");
  const [copied, setCopied] = useState(false);

  const snippet = SNIPPETS[active];

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(snippet.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
        <div className="flex gap-2" role="tablist" aria-label="Collector install snippets">
          {(["next", "node"] as const).map((tab) => {
            const isSelected = active === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  setActive(tab);
                  setCopied(false);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  isSelected
                    ? "bg-[var(--accent)] text-zinc-950"
                    : "text-[var(--muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]"
                }`}
              >
                {SNIPPETS[tab].title}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text)] transition hover:border-[var(--accent)]"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Copy snippet
            </>
          )}
        </button>
      </div>
      <div className="px-4 pt-3 text-xs text-[var(--muted)]">{snippet.subtitle}</div>
      <pre className="overflow-x-auto p-4 text-xs leading-relaxed text-zinc-100 sm:text-sm">
        <code>{snippet.code}</code>
      </pre>
    </div>
  );
}
