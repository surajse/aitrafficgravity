import type { AuditReport } from "@aitrafficgravity/shared";
import { DEFAULT_AUDITOR_USER_AGENT } from "@aitrafficgravity/shared";

import { analyzeHtmlDocument } from "./markdown-estimator.js";
import { analyzeRobotsTxt } from "./robots-analyzer.js";
import { buildAuditReport } from "./score.js";
import type { SafeFetchOptions, SafeFetchResult } from "./ssrf-guard.js";
import { safeFetch, sanitizeAuditUrl } from "./ssrf-guard.js";

export type { HtmlAnalysisResult } from "./markdown-estimator.js";
export { analyzeHtmlDocument } from "./markdown-estimator.js";
export type { RobotsAnalysis } from "./robots-analyzer.js";
export {
  analyzeRobotsTxt,
  CORE_AUDIT_BOTS,
  SEARCH_BOTS,
  TRAINING_BOTS,
} from "./robots-analyzer.js";
export type { ScoreComputationInput } from "./score.js";
export { buildAuditReport, computeGravityScoreBreakdown } from "./score.js";
export type {
  NodeLookupCallback,
  SafeDnsResolver,
  SafeFetchOptions,
  SafeFetchResult,
} from "./ssrf-guard.js";
export {
  createPinnedSafeLookup,
  DEFAULT_AUDITOR_UA,
  DEFAULT_FETCH_TIMEOUT_MS,
  DEFAULT_MAX_BODY_BYTES,
  DEFAULT_MAX_REDIRECTS,
  isBlockedIp,
  SsrfError,
  safeFetch,
  sanitizeAuditUrl,
} from "./ssrf-guard.js";

export interface AuditUrlOptions {
  safeFetchImpl?: (url: string, options?: SafeFetchOptions) => Promise<SafeFetchResult>;
  resolver?: SafeFetchOptions["resolver"];
  now?: () => string;
}

async function tryOptionalProbe(
  fetcher: (url: string, options?: SafeFetchOptions) => Promise<SafeFetchResult>,
  targetUrl: string,
  options: SafeFetchOptions,
): Promise<SafeFetchResult | null> {
  try {
    return await fetcher(targetUrl, options);
  } catch {
    return null;
  }
}

/**
 * Runs a complete, SSRF-hardened AI readiness audit against a public URL.
 * Probes homepage HTML, `Accept: text/markdown`, `/robots.txt`, `/llms.txt`,
 * and `/.well-known/mcp` using the honest `AITrafficGravity-Auditor/1.0` UA.
 */
export async function auditUrl(
  rawUrl: string,
  options: AuditUrlOptions = {},
): Promise<AuditReport> {
  const sanitized = sanitizeAuditUrl(rawUrl);
  const fetcher = options.safeFetchImpl ?? safeFetch;
  const baseFetchOpts: SafeFetchOptions = { resolver: options.resolver };

  const homepage = await fetcher(sanitized.toString(), baseFetchOpts);
  const origin = sanitized.origin;

  const [markdownProbe, robotsRes, llmsRes, mcpRes] = await Promise.all([
    tryOptionalProbe(fetcher, sanitized.toString(), {
      ...baseFetchOpts,
      headers: { accept: "text/markdown" },
    }),
    tryOptionalProbe(fetcher, `${origin}/robots.txt`, baseFetchOpts),
    tryOptionalProbe(fetcher, `${origin}/llms.txt`, baseFetchOpts),
    tryOptionalProbe(fetcher, `${origin}/.well-known/mcp`, baseFetchOpts),
  ]);

  const contentSignalHeader = homepage.headers.get("content-signal");
  const robotsContentType = robotsRes?.headers.get("content-type")?.toLowerCase() ?? "";
  const robotsReachable =
    robotsRes !== null &&
    robotsRes.status >= 200 &&
    robotsRes.status < 300 &&
    !robotsContentType.includes("text/html");

  const markdownContentType = markdownProbe?.headers.get("content-type")?.toLowerCase() ?? "";
  const supportsMarkdownNegotiation =
    markdownProbe !== null &&
    markdownProbe.status >= 200 &&
    markdownProbe.status < 300 &&
    markdownContentType.includes("text/markdown");

  const hasLlmsTxt =
    llmsRes !== null &&
    llmsRes.status >= 200 &&
    llmsRes.status < 300 &&
    llmsRes.body.trim().length > 0 &&
    !(llmsRes.headers.get("content-type")?.toLowerCase().includes("text/html") ?? false);

  const hasMcpManifest =
    mcpRes !== null &&
    mcpRes.status >= 200 &&
    mcpRes.status < 300 &&
    (mcpRes.headers.get("content-type")?.toLowerCase().includes("json") ?? false);

  const robots = analyzeRobotsTxt(
    robotsReachable ? (robotsRes?.body ?? null) : null,
    robotsReachable,
    Boolean(contentSignalHeader && contentSignalHeader.trim().length > 0),
  );

  const htmlAnalysis = analyzeHtmlDocument(homepage.body);

  return buildAuditReport({
    url: sanitized.toString(),
    auditedAt: options.now?.() ?? new Date().toISOString(),
    statusCode: homepage.status,
    supportsMarkdownNegotiation,
    hasLlmsTxt,
    hasMcpManifest,
    robots,
    html: htmlAnalysis,
    auditorUserAgent: DEFAULT_AUDITOR_USER_AGENT,
  });
}
