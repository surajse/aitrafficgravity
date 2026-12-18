import { matchBotByUserAgent } from "@aitrafficgravity/bot-registry";

export const DEFAULT_EDGE_TIMEOUT_MS = 1500;
const DEFAULT_INGEST_URL = "https://ingest.aitrafficgravity.com";

export type EdgeFetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface GravityEdgeConfig {
  /** Site ingest secret key (`atg_ing_*`). */
  apiKey: string;
  /** Optional custom ingest worker base URL. */
  ingestUrl?: string;
  /** Beacon abort timeout in milliseconds (default: 1500ms). */
  timeoutMs?: number;
  /** Optional custom fetch implementation (useful for testing). */
  fetchImpl?: EdgeFetchLike;
  /** Optional error hook; errors are ALWAYS swallowed so client requests never break. */
  onError?: (error: unknown) => void;
  /** Optional path filter; return false to skip telemetry for a request path. */
  shouldTrackPath?: (path: string) => boolean;
}

export interface EdgeRequestLike {
  url: string;
  method: string;
  headers: {
    get(name: string): string | null;
  };
}

export interface EdgeFetchEventLike {
  waitUntil(promise: Promise<unknown>): void;
}

export interface EdgeBeaconEvent {
  timestamp: string;
  path: string;
  method: string;
  status: number;
  bytes_served: number;
  user_agent: string;
  bot_id: string;
  bot_category: string;
  markdown_served: boolean;
  collector: "next";
}

function resolveIngestEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  return `${trimmed}/v1/ingest/batch`;
}

function extractPath(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.pathname.slice(0, 512) || "/";
  } catch {
    return rawUrl.startsWith("/") ? rawUrl.slice(0, 512) : "/";
  }
}

function normalizeMethod(rawMethod: string): string {
  const upper = rawMethod.trim().toUpperCase();
  const allowed = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
  return allowed.has(upper) ? upper : "GET";
}

/**
 * Fires a single non-blocking telemetry beacon for a detected bot request.
 * Strictly fail-open: never throws or rejects regardless of network errors or timeouts.
 * Contains ZERO visitor IP PII and holds ZERO in-memory batch timers.
 */
export async function sendEdgeBeacon(
  config: GravityEdgeConfig,
  event: EdgeBeaconEvent,
  transientSourceIp?: string | null,
): Promise<void> {
  const endpoint = resolveIngestEndpoint(config.ingestUrl ?? DEFAULT_INGEST_URL);
  const fetchFn: EdgeFetchLike = config.fetchImpl ?? fetch;
  const timeoutMs = config.timeoutMs ?? DEFAULT_EDGE_TIMEOUT_MS;

  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer ${config.apiKey}`,
  };
  // Forwarded strictly as a transient verification header (never stored in D1 payload_json).
  if (transientSourceIp && transientSourceIp.trim().length > 0) {
    headers["x-atg-source-ip"] = transientSourceIp.trim();
  }

  try {
    await fetchFn(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        collector: "next",
        events: [event],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    try {
      config.onError?.(error);
    } catch {
      // Never propagate user callback errors into the edge runtime.
    }
  }
}

/**
 * Creates a stateless Next.js Edge Middleware observer.
 * Each matched AI bot hit triggers a single `event.waitUntil()` beacon with
 * a 1500ms timeout and strict fail-open semantics. Non-bot traffic and
 * robots.txt-only tokens (like `Google-Extended`) are ignored immediately.
 */
export function createGravityEdgeMiddleware(config: GravityEdgeConfig) {
  return function gravityEdgeMiddleware(req: EdgeRequestLike, event: EdgeFetchEventLike): void {
    try {
      const userAgent = req.headers.get("user-agent") ?? "";
      const bot = matchBotByUserAgent(userAgent);
      if (bot === null) {
        return;
      }

      const path = extractPath(req.url);
      if (config.shouldTrackPath && !config.shouldTrackPath(path)) {
        return;
      }

      const acceptHeader = req.headers.get("accept") ?? "";
      const markdownServed = acceptHeader.toLowerCase().includes("text/markdown");
      const sourceIp =
        req.headers.get("cf-connecting-ip") ??
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
        null;

      const beacon: EdgeBeaconEvent = {
        timestamp: new Date().toISOString(),
        path,
        method: normalizeMethod(req.method),
        status: 200,
        bytes_served: 0,
        user_agent: userAgent.slice(0, 512),
        bot_id: bot.id,
        bot_category: bot.category,
        markdown_served: markdownServed,
        collector: "next",
      };

      event.waitUntil(sendEdgeBeacon(config, beacon, sourceIp));
    } catch (error) {
      try {
        config.onError?.(error);
      } catch {
        // Strict fail-open.
      }
    }
  };
}
