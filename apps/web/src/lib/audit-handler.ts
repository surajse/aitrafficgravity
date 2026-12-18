import { SsrfError } from "@aitrafficgravity/auditor-core";
import { NextResponse } from "next/server";
import { z } from "zod";

import type { AuditServiceDeps } from "@/lib/audit-service";
import { AuditUpstreamError, runOrGetCachedAudit } from "@/lib/audit-service";
import type { AuditRateLimiter } from "@/lib/rate-limit";
import { getDefaultAuditRateLimiter } from "@/lib/rate-limit";

const AuditRequestSchema = z.object({
  url: z.string().trim().min(1, "URL is required.").max(2048, "URL is too long."),
});

export interface AuditHandlerDeps extends AuditServiceDeps {
  rateLimiter?: AuditRateLimiter;
}

function extractClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp && realIp.length > 0 ? realIp : "unknown";
}

export function createAuditPostHandler(deps: AuditHandlerDeps = {}) {
  return async function handlePost(request: Request): Promise<NextResponse> {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const parsed = AuditRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid audit URL." },
        { status: 400 },
      );
    }

    let rateLimiter: AuditRateLimiter;
    try {
      rateLimiter = deps.rateLimiter ?? getDefaultAuditRateLimiter();
    } catch {
      return NextResponse.json(
        { error: "Audit rate limiter is not configured on this server." },
        { status: 503 },
      );
    }

    const clientIp = extractClientIp(request);
    const limitResult = await rateLimiter.check(clientIp);
    const rateHeaders = {
      "X-RateLimit-Limit": String(limitResult.limit),
      "X-RateLimit-Remaining": String(limitResult.remaining),
      "X-RateLimit-Reset": String(limitResult.reset),
    };

    if (!limitResult.success) {
      return NextResponse.json(
        { error: "Rate limit exceeded (5 free audits per hour per IP)." },
        { status: 429, headers: rateHeaders },
      );
    }

    try {
      const result = await runOrGetCachedAudit(parsed.data.url, deps);
      return NextResponse.json(result, { status: 200, headers: rateHeaders });
    } catch (error) {
      if (error instanceof SsrfError) {
        return NextResponse.json({ error: error.message }, { status: 400, headers: rateHeaders });
      }
      if (error instanceof AuditUpstreamError) {
        return NextResponse.json(
          { error: `Failed to fetch target URL: ${error.message}` },
          { status: 502, headers: rateHeaders },
        );
      }
      return NextResponse.json(
        { error: "Audit service encountered a configuration error." },
        { status: 503, headers: rateHeaders },
      );
    }
  };
}
