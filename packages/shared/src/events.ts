import { z } from "zod";

import { BotCategorySchema, BotVerificationTierSchema } from "./bot.js";

export const MAX_INGEST_BATCH_EVENTS = 50;
export const MAX_INGEST_BATCH_BYTES = 65_536;
export const MAX_EVENT_PATH_LENGTH = 512;
export const MAX_USER_AGENT_LENGTH = 512;
export const ATG_REF_REGEX = /^atg_r_[0-9a-f]{16,64}$/;

const textEncoder = new TextEncoder();

/**
 * Computes UTF-8 byte length using standard Web API TextEncoder so the helper
 * works identically on Node.js, Next.js Edge Middleware, and Cloudflare Workers.
 */
export function utf8ByteLength(input: string): number {
  return textEncoder.encode(input).byteLength;
}

export const HttpMethodSchema = z.enum([
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
]);
export type HttpMethod = z.infer<typeof HttpMethodSchema>;

export const CollectorKindSchema = z.enum(["next", "node", "cloudflare", "wp", "unknown"]);
export type CollectorKind = z.infer<typeof CollectorKindSchema>;

export const EventTimestampSchema = z.union([z.int().positive(), z.iso.datetime({ offset: true })]);
export type EventTimestamp = z.infer<typeof EventTimestampSchema>;

export const AttributionTypeSchema = z.enum(["observed_explicit", "probabilistic_dark_ai"]);
export type AttributionType = z.infer<typeof AttributionTypeSchema>;

/**
 * Edge telemetry event schema. Uses default Zod object stripping so accidental
 * unknown or raw visitor PII fields (e.g., client_ip, email, cookie) are
 * silently stripped rather than persisted.
 */
export const BotEdgeEventSchema = z.object({
  event_id: z.string().min(1).max(128).optional(),
  timestamp: EventTimestampSchema,
  site_id: z.string().min(1).max(128).optional(),
  path: z
    .string()
    .min(1)
    .max(MAX_EVENT_PATH_LENGTH)
    .refine((p) => p.startsWith("/"), "path must start with '/'"),
  method: HttpMethodSchema,
  status: z.int().min(100).max(599),
  bytes_served: z.int().min(0).default(0),
  latency_ms: z.number().min(0).max(120_000).optional(),
  user_agent: z.string().max(MAX_USER_AGENT_LENGTH),
  bot_id: z.string().min(1).max(64).optional(),
  bot_category: BotCategorySchema.optional(),
  verification_tier: BotVerificationTierSchema.optional(),
  robots_policy_violation: z.boolean().default(false),
  markdown_served: z.boolean().default(false),
  est_tokens_saved: z.int().min(0).default(0),
  content_type: z.string().max(128).optional(),
  collector: CollectorKindSchema.optional(),
});
export type BotEdgeEvent = z.infer<typeof BotEdgeEventSchema>;

/**
 * Non-PII client attribution visit event carrying the first-party atg_ref
 * checkout handoff token.
 */
export const ClientVisitEventSchema = z.object({
  atg_ref: z.string().regex(ATG_REF_REGEX, "atg_ref must match atg_r_<16-64 lowercase hex chars>"),
  timestamp: EventTimestampSchema,
  landing_path: z
    .string()
    .min(1)
    .max(MAX_EVENT_PATH_LENGTH)
    .refine((p) => p.startsWith("/"), "landing_path must start with '/'"),
  referrer_origin: z.string().max(256).optional(),
  ai_engine: z.string().min(1).max(64).optional(),
  attribution_type: AttributionTypeSchema,
  confidence_score: z.number().min(0).max(1).optional(),
});
export type ClientVisitEvent = z.infer<typeof ClientVisitEventSchema>;

/**
 * Canonical ingest batch envelope stored as 1 JSON blob row in Cloudflare D1
 * `raw_event_batches`. Enforces max 50 events and strictly < 64 KB UTF-8 JSON.
 */
export const BatchIngestPayloadSchema = z
  .object({
    site_token: z.string().min(1).max(128).optional(),
    collector: CollectorKindSchema.optional(),
    events: z.array(BotEdgeEventSchema).min(1).max(MAX_INGEST_BATCH_EVENTS),
  })
  .superRefine((val, ctx) => {
    const serializedBytes = utf8ByteLength(JSON.stringify(val));
    if (serializedBytes >= MAX_INGEST_BATCH_BYTES) {
      ctx.addIssue({
        code: "custom",
        message: `Batch serialized JSON payload must be strictly less than ${MAX_INGEST_BATCH_BYTES} bytes (received ${serializedBytes} bytes).`,
        input: val,
      });
    }
  });
export type BatchIngestPayload = z.infer<typeof BatchIngestPayloadSchema>;
