import type {
  AuditUrlOptions,
  HtmlAnalysisResult,
  RobotsAnalysis,
} from "@aitrafficgravity/auditor-core";
import { analyzeHtmlDocument, analyzeRobotsTxt, auditUrl } from "@aitrafficgravity/auditor-core";
import type { AuditReport } from "@aitrafficgravity/shared";
import { z } from "zod";

export const AuditDomainInputSchema = z.object({
  url: z.string().trim().min(1).max(2048).describe("Public http(s) URL to audit for AI readiness."),
});

export const GenerateCollectorInputSchema = z.object({
  framework: z
    .enum(["next", "node", "hono"])
    .describe(
      "Target runtime framework (next = stateless Edge waitUntil, node/hono = micro-batch).",
    ),
});

export const CheckRobotsInputSchema = z.object({
  robotsTxt: z.string().describe("Full contents of /robots.txt to analyze."),
  contentSignalHeader: z
    .boolean()
    .optional()
    .describe("Whether the origin returns a Content-Signal HTTP response header."),
});

export const EstimateMarkdownInputSchema = z.object({
  html: z.string().min(1).describe("Raw HTML document string to analyze."),
});

export interface CollectorSnippetResult {
  framework: "next" | "node" | "hono";
  packageName: string;
  mode: "stateless_edge_waituntil" | "node_micro_batch";
  installCommand: string;
  code: string;
  notes: string[];
}

export async function handleAuditDomain(
  input: z.infer<typeof AuditDomainInputSchema>,
  options: AuditUrlOptions = {},
): Promise<AuditReport> {
  return auditUrl(input.url, options);
}

export function handleGenerateCollectorMiddleware(
  input: z.infer<typeof GenerateCollectorInputSchema>,
): CollectorSnippetResult {
  switch (input.framework) {
    case "next":
      return {
        framework: "next",
        packageName: "@aitrafficgravity/collector-next",
        mode: "stateless_edge_waituntil",
        installCommand: "pnpm add @aitrafficgravity/collector-next",
        code: `// middleware.ts (Next.js Edge — stateless waitUntil beacon, zero timers)
import { createGravityEdgeMiddleware } from "@aitrafficgravity/collector-next";
import type { NextFetchEvent, NextRequest } from "next/server";
import { NextResponse } from "next/server";

const trackBot = createGravityEdgeMiddleware({
  apiKey: process.env.ATG_INGEST_KEY!,
  timeoutMs: 1500,
});

export function middleware(req: NextRequest, event: NextFetchEvent) {
  trackBot(req, event);
  return NextResponse.next();
}`,
        notes: [
          "Uses event.waitUntil() with a 1500ms timeout and strict fail-open catch.",
          "Never uses 5-second in-memory batch timers inside stateless edge isolates.",
          "Store ATG_INGEST_KEY (atg_ing_*) in server environment variables only.",
        ],
      };

    case "node":
      return {
        framework: "node",
        packageName: "@aitrafficgravity/collector-node",
        mode: "node_micro_batch",
        installCommand: "pnpm add @aitrafficgravity/collector-node",
        code: `// server.ts (Node.js / Express — 25-event / 5s micro-batching)
import express from "express";
import { createNodeMiddleware } from "@aitrafficgravity/collector-node";

const app = express();
app.use(
  createNodeMiddleware({
    apiKey: process.env.ATG_INGEST_KEY!,
    batchSize: 25,
    flushIntervalMs: 5000,
    autoRegisterSigterm: true,
  }),
);`,
        notes: [
          "Micro-batches 25 events or flushes every 5 seconds with timer.unref().",
          "Gracefully drains pending events on SIGTERM.",
          "Store ATG_INGEST_KEY (atg_ing_*) in server environment variables only.",
        ],
      };

    case "hono":
      return {
        framework: "hono",
        packageName: "@aitrafficgravity/collector-node",
        mode: "node_micro_batch",
        installCommand: "pnpm add @aitrafficgravity/collector-node",
        code: `// server.ts (Hono on Node.js — 25-event / 5s micro-batching)
import { Hono } from "hono";
import { createHonoCollectorMiddleware } from "@aitrafficgravity/collector-node";

const app = new Hono();
app.use(
  "*",
  createHonoCollectorMiddleware({
    apiKey: process.env.ATG_INGEST_KEY!,
    batchSize: 25,
    flushIntervalMs: 5000,
    autoRegisterSigterm: true,
  }),
);`,
        notes: [
          "Framework-agnostic Hono middleware adapter with zero runtime dep on hono.",
          "For Cloudflare Workers isolates, use a per-hit ctx.waitUntil() beacon instead of timers.",
          "Store ATG_INGEST_KEY (atg_ing_*) in server environment variables only.",
        ],
      };
  }
}

export function handleCheckRobotsPolicy(
  input: z.infer<typeof CheckRobotsInputSchema>,
): RobotsAnalysis {
  return analyzeRobotsTxt(input.robotsTxt, true, input.contentSignalHeader ?? false);
}

export function handleEstimateMarkdownSavings(
  input: z.infer<typeof EstimateMarkdownInputSchema>,
): HtmlAnalysisResult {
  return analyzeHtmlDocument(input.html);
}
