import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { z } from "zod";

export const AUDIT_RATE_LIMIT_MAX = 5;
export const AUDIT_RATE_LIMIT_WINDOW = "1 h";

export interface RateLimitDecision {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
}

export interface AuditRateLimiter {
  check(identifier: string): Promise<RateLimitDecision>;
}

const UpstashEnvSchema = z.object({
  UPSTASH_REDIS_REST_URL: z.url("UPSTASH_REDIS_REST_URL must be a valid URL."),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1, "UPSTASH_REDIS_REST_TOKEN is required."),
});

let cachedLimiter: AuditRateLimiter | null = null;

export function createUpstashAuditRateLimiter(): AuditRateLimiter {
  const parsed = UpstashEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".") || "env"}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid Upstash Redis configuration: ${details}`);
  }

  const redis = new Redis({
    url: parsed.data.UPSTASH_REDIS_REST_URL,
    token: parsed.data.UPSTASH_REDIS_REST_TOKEN,
  });

  const ratelimit = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(AUDIT_RATE_LIMIT_MAX, AUDIT_RATE_LIMIT_WINDOW),
    prefix: "atg:audit",
  });

  return {
    async check(identifier: string): Promise<RateLimitDecision> {
      const result = await ratelimit.limit(identifier);
      return {
        success: result.success,
        limit: result.limit,
        remaining: result.remaining,
        reset: result.reset,
      };
    },
  };
}

export function getDefaultAuditRateLimiter(): AuditRateLimiter {
  if (!cachedLimiter) {
    cachedLimiter = createUpstashAuditRateLimiter();
  }
  return cachedLimiter;
}
