import type { BotCategory, BotVerificationTier } from "@aitrafficgravity/shared";
import { NextResponse } from "next/server";

import type { OrgContext } from "@/lib/tenant";
import { AuthError, requireOrgContext } from "@/lib/tenant";

export interface RollupRowView {
  bucketStart: Date | string;
  botId: string;
  botCategory: BotCategory;
  verificationTier: BotVerificationTier;
  pathGroup: string;
  statusClass: string;
  robotsPolicyViolation: boolean;
  markdownServed: boolean;
  requestCount: number;
  bytesServed: number;
  estTokensSaved: number;
}

export interface TelemetrySummary {
  siteId: string;
  range: "24h" | "7d";
  totalRequests: number;
  verifiedRequests: number;
  verifiedCryptoRequests: number;
  verifiedIpRequests: number;
  unverifiedRequests: number;
  robotsViolations: number;
  markdownServedCount: number;
  estTokensSaved: number;
  categoryBreakdown: Record<BotCategory, number>;
  topPathGroups: Array<{ pathGroup: string; requests: number }>;
  recentRollups: RollupRowView[];
}

export interface TelemetryRepository {
  siteBelongsToOrg(orgId: string, siteId: string): Promise<boolean>;
  listRollups(orgId: string, siteId: string, since: Date): Promise<RollupRowView[]>;
}

export interface TelemetryHandlerDeps {
  resolveOrgContext?: (request: Request) => Promise<OrgContext>;
  createRepo?: (ctx: OrgContext) => TelemetryRepository;
  now?: () => Date;
}

export function aggregateTelemetrySummary(
  siteId: string,
  range: "24h" | "7d",
  rows: readonly RollupRowView[],
): TelemetrySummary {
  const categoryBreakdown: Record<BotCategory, number> = {
    training_crawler: 0,
    search_rag_indexer: 0,
    user_action_fetcher: 0,
    undeclared_scraper: 0,
  };
  const pathTotals = new Map<string, number>();

  let totalRequests = 0;
  let verifiedCryptoRequests = 0;
  let verifiedIpRequests = 0;
  let unverifiedRequests = 0;
  let robotsViolations = 0;
  let markdownServedCount = 0;
  let estTokensSaved = 0;

  for (const row of rows) {
    totalRequests += row.requestCount;
    categoryBreakdown[row.botCategory] += row.requestCount;

    if (row.verificationTier === "verified_crypto") {
      verifiedCryptoRequests += row.requestCount;
    } else if (row.verificationTier === "verified_ip") {
      verifiedIpRequests += row.requestCount;
    } else {
      unverifiedRequests += row.requestCount;
    }

    if (row.robotsPolicyViolation) {
      robotsViolations += row.requestCount;
    }
    if (row.markdownServed) {
      markdownServedCount += row.requestCount;
    }
    estTokensSaved += row.estTokensSaved;

    pathTotals.set(row.pathGroup, (pathTotals.get(row.pathGroup) ?? 0) + row.requestCount);
  }

  const topPathGroups = [...pathTotals.entries()]
    .map(([pathGroup, requests]) => ({ pathGroup, requests }))
    .sort((a, b) => b.requests - a.requests)
    .slice(0, 10);

  return {
    siteId,
    range,
    totalRequests,
    verifiedRequests: verifiedCryptoRequests + verifiedIpRequests,
    verifiedCryptoRequests,
    verifiedIpRequests,
    unverifiedRequests,
    robotsViolations,
    markdownServedCount,
    estTokensSaved,
    categoryBreakdown,
    topPathGroups,
    recentRollups: rows.slice(0, 30),
  };
}

function defaultTelemetryRepo(ctx: OrgContext): TelemetryRepository {
  return {
    async siteBelongsToOrg(_orgId, siteId) {
      const rows = await ctx.scopedDb.getSiteById(siteId);
      return rows.length > 0;
    },
    async listRollups(_orgId, siteId, since) {
      const rows = await ctx.scopedDb.listBotRollups(siteId, since);
      return rows.map((row) => ({
        bucketStart: row.bucketStart,
        botId: row.botId,
        botCategory: row.botCategory,
        verificationTier: row.verificationTier,
        pathGroup: row.pathGroup,
        statusClass: row.statusClass,
        robotsPolicyViolation: row.robotsPolicyViolation,
        markdownServed: row.markdownServed,
        requestCount: row.requestCount,
        bytesServed: row.bytesServed,
        estTokensSaved: row.estTokensSaved,
      }));
    },
  };
}

export function createTelemetryHandler(deps: TelemetryHandlerDeps = {}) {
  const resolveCtx = deps.resolveOrgContext ?? ((req: Request) => requireOrgContext(req));
  const getRepo = deps.createRepo ?? defaultTelemetryRepo;

  return async function handleGetTelemetry(request: Request): Promise<NextResponse> {
    let ctx: OrgContext;
    try {
      ctx = await resolveCtx(request);
    } catch (error) {
      if (error instanceof AuthError) {
        return NextResponse.json({ error: error.message }, { status: error.status });
      }
      return NextResponse.json({ error: "Auth service unavailable." }, { status: 503 });
    }

    const url = new URL(request.url);
    const siteId = url.searchParams.get("siteId")?.trim() ?? "";
    const rangeParam = url.searchParams.get("range");
    const range: "24h" | "7d" = rangeParam === "7d" ? "7d" : "24h";

    if (siteId.length === 0) {
      return NextResponse.json({ error: "siteId query parameter is required." }, { status: 400 });
    }

    const repo = getRepo(ctx);
    const owned = await repo.siteBelongsToOrg(ctx.orgId, siteId);
    if (!owned) {
      return NextResponse.json({ error: "Site not found." }, { status: 404 });
    }

    const now = deps.now?.() ?? new Date();
    const windowMs = range === "7d" ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const since = new Date(now.getTime() - windowMs);

    try {
      const rows = await repo.listRollups(ctx.orgId, siteId, since);
      return NextResponse.json(aggregateTelemetrySummary(siteId, range, rows), { status: 200 });
    } catch {
      return NextResponse.json({ error: "Telemetry database unavailable." }, { status: 503 });
    }
  };
}
