import { matchBotByUserAgent } from "@aitrafficgravity/bot-registry";

export const DEFAULT_BATCH_SIZE = 25;
export const DEFAULT_FLUSH_INTERVAL_MS = 5000;
export const DEFAULT_NODE_TIMEOUT_MS = 3000;
export const DEFAULT_MAX_BUFFER_SIZE = 500;
const MAX_ALLOWED_BATCH_SIZE = 50;
const DEFAULT_INGEST_URL = "https://ingest.aitrafficgravity.com";

export type NodeFetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface NodeCollectedEvent {
  timestamp: string;
  path: string;
  method: string;
  status: number;
  bytes_served: number;
  latency_ms?: number;
  user_agent: string;
  bot_id: string;
  bot_category: string;
  markdown_served: boolean;
  collector: "node";
}

export interface GravityNodeConfig {
  /** Site ingest secret key (`atg_ing_*`). */
  apiKey: string;
  /** Optional custom ingest worker base URL. */
  ingestUrl?: string;
  /** Events per micro-batch flush (default: 25, capped at 50). */
  batchSize?: number;
  /** Background flush timer interval in milliseconds (default: 5000ms). */
  flushIntervalMs?: number;
  /** HTTP request abort timeout in milliseconds (default: 3000ms). */
  timeoutMs?: number;
  /** Hard upper bound on queued events to prevent OOM during ingest outages (default: 500). */
  maxBufferSize?: number;
  /** Optional custom fetch implementation (for testing). */
  fetchImpl?: NodeFetchLike;
  /** Optional error hook; errors are ALWAYS swallowed so host servers never crash. */
  onError?: (error: unknown) => void;
  /** Register a graceful SIGTERM listener automatically (default: false). */
  autoRegisterSigterm?: boolean;
}

function resolveIngestEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  return `${trimmed}/v1/ingest/batch`;
}

function extractPath(rawUrl: string): string {
  const withoutQuery = rawUrl.split("?")[0] ?? rawUrl;
  const trimmed = withoutQuery.trim();
  if (trimmed.length === 0) {
    return "/";
  }
  return (trimmed.startsWith("/") ? trimmed : `/${trimmed}`).slice(0, 512);
}

function normalizeMethod(rawMethod: string | undefined): string {
  const upper = (rawMethod ?? "GET").trim().toUpperCase();
  const allowed = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
  return allowed.has(upper) ? upper : "GET";
}

/**
 * In-memory micro-batching telemetry collector strictly for long-lived Node.js
 * servers (Express, Hono, Fastify). Do NOT use inside stateless edge isolates
 * (use `@aitrafficgravity/collector-next` instead).
 */
export class GravityBatchCollector {
  private readonly endpoint: string;
  private readonly apiKey: string;
  private readonly batchSize: number;
  private readonly flushIntervalMs: number;
  private readonly timeoutMs: number;
  private readonly maxBufferSize: number;
  private readonly fetchFn: NodeFetchLike;
  private readonly onError?: (error: unknown) => void;

  private queue: NodeCollectedEvent[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private unregisterSigterm: (() => void) | null = null;
  private closed = false;

  constructor(config: GravityNodeConfig) {
    this.endpoint = resolveIngestEndpoint(config.ingestUrl ?? DEFAULT_INGEST_URL);
    this.apiKey = config.apiKey;
    const requestedBatch = config.batchSize ?? DEFAULT_BATCH_SIZE;
    this.batchSize = Math.max(1, Math.min(MAX_ALLOWED_BATCH_SIZE, requestedBatch));
    this.flushIntervalMs = Math.max(100, config.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS);
    this.timeoutMs = config.timeoutMs ?? DEFAULT_NODE_TIMEOUT_MS;
    this.maxBufferSize = Math.max(this.batchSize, config.maxBufferSize ?? DEFAULT_MAX_BUFFER_SIZE);
    this.fetchFn = config.fetchImpl ?? fetch;
    this.onError = config.onError;

    this.startTimer();
    if (config.autoRegisterSigterm) {
      this.unregisterSigterm = this.registerShutdownHook();
    }
  }

  private startTimer(): void {
    if (this.timer !== null || this.closed) {
      return;
    }
    this.timer = setInterval(() => {
      void this.flush();
    }, this.flushIntervalMs);
    if (typeof this.timer.unref === "function") {
      this.timer.unref();
    }
  }

  get pendingCount(): number {
    return this.queue.length;
  }

  enqueue(event: NodeCollectedEvent): void {
    if (this.closed) {
      return;
    }
    if (this.queue.length >= this.maxBufferSize) {
      // Drop oldest event to bound memory during extended ingest outages.
      this.queue.shift();
    }
    this.queue.push(event);

    if (this.queue.length >= this.batchSize) {
      void this.flush();
    }
  }

  async flush(): Promise<void> {
    while (this.queue.length > 0) {
      const batch = this.queue.splice(0, this.batchSize);
      try {
        await this.fetchFn(this.endpoint, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify({
            collector: "node",
            events: batch,
          }),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (error) {
        try {
          this.onError?.(error);
        } catch {
          // Strict fail-open.
        }
      }
    }
  }

  registerShutdownHook(): () => void {
    if (typeof process === "undefined" || typeof process.on !== "function") {
      return () => {};
    }
    const handler = () => {
      void this.shutdown();
    };
    process.on("SIGTERM", handler);
    return () => {
      process.off("SIGTERM", handler);
    };
  }

  async shutdown(): Promise<void> {
    this.closed = true;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.unregisterSigterm !== null) {
      this.unregisterSigterm();
      this.unregisterSigterm = null;
    }
    await this.flush();
  }
}

export interface NodeRequestLike {
  url?: string;
  originalUrl?: string;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

export interface NodeResponseLike {
  statusCode?: number;
  getHeader?(name: string): string | string[] | number | undefined;
  on(event: "finish", listener: () => void): unknown;
}

function readHeader(headers: Record<string, string | string[] | undefined>, name: string): string {
  const value = headers[name] ?? headers[name.toLowerCase()];
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    return value[0] ?? "";
  }
  return "";
}

/**
 * Express / Connect / Node HTTP middleware adapter.
 * Records only matched AI bots (skipping normal browsers and Google-Extended)
 * once the response finishes, never delaying or breaking request handling.
 */
export function createNodeMiddleware(
  config: GravityNodeConfig,
  collector = new GravityBatchCollector(config),
) {
  const middleware = (req: NodeRequestLike, res: NodeResponseLike, next: () => void): void => {
    try {
      const userAgent = readHeader(req.headers, "user-agent");
      const bot = matchBotByUserAgent(userAgent);
      if (bot !== null) {
        const startedAt = Date.now();
        res.on("finish", () => {
          try {
            const rawContentType = res.getHeader?.("content-type");
            const contentType =
              typeof rawContentType === "string"
                ? rawContentType
                : Array.isArray(rawContentType)
                  ? (rawContentType[0] ?? "")
                  : "";
            const rawLen = res.getHeader?.("content-length");
            const bytesServed = rawLen !== undefined ? Number(rawLen) : 0;

            collector.enqueue({
              timestamp: new Date(startedAt).toISOString(),
              path: extractPath(req.originalUrl ?? req.url ?? "/"),
              method: normalizeMethod(req.method),
              status: res.statusCode ?? 200,
              bytes_served:
                Number.isFinite(bytesServed) && bytesServed >= 0 ? Math.floor(bytesServed) : 0,
              latency_ms: Math.max(0, Date.now() - startedAt),
              user_agent: userAgent.slice(0, 512),
              bot_id: bot.id,
              bot_category: bot.category,
              markdown_served: contentType.toLowerCase().includes("text/markdown"),
              collector: "node",
            });
          } catch (error) {
            config.onError?.(error);
          }
        });
      }
    } catch (error) {
      config.onError?.(error);
    }
    next();
  };

  return Object.assign(middleware, { collector });
}

export interface HonoContextLike {
  req: {
    path: string;
    method: string;
    header(name: string): string | undefined;
  };
  res: {
    status: number;
    headers: {
      get(name: string): string | null;
    };
  };
}

/**
 * Framework-agnostic Hono-compatible middleware adapter (zero runtime dep on hono).
 */
export function createHonoCollectorMiddleware(
  config: GravityNodeConfig,
  collector = new GravityBatchCollector(config),
) {
  const middleware = async (c: HonoContextLike, next: () => Promise<void>): Promise<void> => {
    const userAgent = c.req.header("user-agent") ?? "";
    const bot = matchBotByUserAgent(userAgent);
    const startedAt = bot !== null ? Date.now() : 0;

    await next();

    if (bot === null) {
      return;
    }

    try {
      const contentType = c.res.headers.get("content-type") ?? "";
      const rawLen = c.res.headers.get("content-length");
      const bytesServed = rawLen ? Number(rawLen) : 0;

      collector.enqueue({
        timestamp: new Date(startedAt).toISOString(),
        path: extractPath(c.req.path),
        method: normalizeMethod(c.req.method),
        status: c.res.status,
        bytes_served:
          Number.isFinite(bytesServed) && bytesServed >= 0 ? Math.floor(bytesServed) : 0,
        latency_ms: Math.max(0, Date.now() - startedAt),
        user_agent: userAgent.slice(0, 512),
        bot_id: bot.id,
        bot_category: bot.category,
        markdown_served: contentType.toLowerCase().includes("text/markdown"),
        collector: "node",
      });
    } catch (error) {
      config.onError?.(error);
    }
  };

  return Object.assign(middleware, { collector });
}
