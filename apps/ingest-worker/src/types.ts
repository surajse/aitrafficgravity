import type { BotEdgeEvent, ClientVisitEvent } from "@aitrafficgravity/shared";
import { z } from "zod";

export interface Env {
  DB: D1Database;
  ARCHIVE_BUCKET: R2Bucket;
  ATG_KV: KVNamespace;
  DATABASE_URL?: string;
}

export const IngestKeyRecordSchema = z.object({
  org_id: z.string().min(1),
  site_id: z.string().min(1),
  key_hash: z.string().regex(/^[0-9a-f]{64}$/),
  active: z.boolean(),
});
export type IngestKeyRecord = z.infer<typeof IngestKeyRecordSchema>;

export const PublicKeyRecordSchema = z.object({
  org_id: z.string().min(1),
  site_id: z.string().min(1),
  allowed_origins: z.array(z.string().min(1)),
  active: z.boolean(),
});
export type PublicKeyRecord = z.infer<typeof PublicKeyRecordSchema>;

export const OrgQuotaRecordSchema = z.object({
  used: z.int().min(0),
  cap: z.int().min(0),
});
export type OrgQuotaRecord = z.infer<typeof OrgQuotaRecordSchema>;

export const BotCidrsRecordSchema = z.record(z.string(), z.array(z.string()));
export type BotCidrsRecord = z.infer<typeof BotCidrsRecordSchema>;

export const Ed25519JwkSchema = z.object({
  kty: z.literal("OKP"),
  crv: z.literal("Ed25519"),
  x: z.string().min(1),
  kid: z.string().min(1).optional(),
});
export type Ed25519Jwk = z.infer<typeof Ed25519JwkSchema>;

export const BotJwksRecordSchema = z.object({
  keys: z.array(Ed25519JwkSchema),
});
export type BotJwksRecord = z.infer<typeof BotJwksRecordSchema>;

export interface EnrichedBotEdgeEvent extends BotEdgeEvent {
  spoof_suspected: boolean;
}

export type StoredBlobPayload =
  | {
      kind: "bot_batch";
      collector: string;
      events: EnrichedBotEdgeEvent[];
    }
  | {
      kind: "client_visit";
      event: ClientVisitEvent;
    };
