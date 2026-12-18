import { classifyBotRequest, matchBotByUserAgent } from "@aitrafficgravity/bot-registry";
import {
  BatchIngestPayloadSchema,
  ClientVisitEventSchema,
  MAX_INGEST_BATCH_BYTES,
  utf8ByteLength,
} from "@aitrafficgravity/shared";
import { Hono } from "hono";

import { verifyIngestKey, verifyPublicToken } from "./auth.js";
import { checkOrgQuota } from "./quota.js";
import { runRollupCron } from "./rollup.js";
import type { BotCidrsRecord, EnrichedBotEdgeEvent, Env, StoredBlobPayload } from "./types.js";
import { BotCidrsRecordSchema } from "./types.js";
import { verifyBotEd25519Signature } from "./verify-crypto.js";

const WORKER_VERSION = "0.5.0";
const textEncoder = new TextEncoder();

async function loadBotCidrs(kv: KVNamespace): Promise<BotCidrsRecord> {
  const raw = await kv.get("bot_cidrs");
  if (!raw) {
    return {};
  }
  try {
    const parsed = BotCidrsRecordSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

function parseJsonSafely(raw: string): { ok: true; data: unknown } | { ok: false } {
  try {
    return { ok: true, data: JSON.parse(raw) };
  } catch {
    return { ok: false };
  }
}

export const app = new Hono<{ Bindings: Env }>();

app.get("/v1/health", (c) => {
  return c.json({
    status: "ok",
    service: "ingest-worker",
    version: WORKER_VERSION,
  });
});

app.post("/v1/ingest/batch", async (c) => {
  const ingestKey = await verifyIngestKey(c.env.ATG_KV, c.req.header("authorization"));
  if (!ingestKey) {
    return c.json({ error: "unauthorized" }, 401);
  }

  const rawBody = await c.req.text();
  if (utf8ByteLength(rawBody) >= MAX_INGEST_BATCH_BYTES) {
    return c.json(
      {
        error: "payload_too_large",
        max_bytes: MAX_INGEST_BATCH_BYTES,
      },
      413,
    );
  }

  const parsedJson = parseJsonSafely(rawBody);
  if (!parsedJson.ok) {
    return c.json({ error: "invalid_json" }, 400);
  }

  const parsedBatch = BatchIngestPayloadSchema.safeParse(parsedJson.data);
  if (!parsedBatch.success) {
    return c.json(
      {
        error: "invalid_batch_payload",
        issues: parsedBatch.error.issues.map((issue) => issue.message),
      },
      400,
    );
  }

  const { events, collector } = parsedBatch.data;
  const quota = await checkOrgQuota(c.env.ATG_KV, ingestKey.org_id, events.length);
  if (!quota.allowed) {
    return c.json(
      {
        error: "monthly_event_quota_exceeded",
        used: quota.used,
        cap: quota.cap,
      },
      429,
    );
  }

  const cidrsByBot = await loadBotCidrs(c.env.ATG_KV);
  const transientClientIp = c.req.header("x-atg-source-ip") ?? c.req.header("cf-connecting-ip");
  const ed25519KeyId = c.req.header("x-atg-ed25519-key-id");
  const ed25519Signature = c.req.header("x-atg-ed25519-signature");
  const rawBodyBytes = textEncoder.encode(rawBody);

  let verifiedCryptoCount = 0;
  let verifiedIpCount = 0;
  let unverifiedCount = 0;
  const cryptoVerifiedByBot = new Map<string, boolean>();
  const enrichedEvents: EnrichedBotEdgeEvent[] = [];

  for (const event of events) {
    const matchedBot = matchBotByUserAgent(event.user_agent);
    let ed25519Verified = false;

    if (matchedBot && ed25519KeyId && ed25519Signature) {
      const cached = cryptoVerifiedByBot.get(matchedBot.id);
      if (cached !== undefined) {
        ed25519Verified = cached;
      } else {
        ed25519Verified = await verifyBotEd25519Signature({
          kv: c.env.ATG_KV,
          botId: matchedBot.id,
          keyId: ed25519KeyId,
          signatureBase64: ed25519Signature,
          messageBytes: rawBodyBytes,
        });
        cryptoVerifiedByBot.set(matchedBot.id, ed25519Verified);
      }
    }

    const classification = classifyBotRequest({
      userAgent: event.user_agent,
      clientIp: transientClientIp,
      cidrsByBot,
      ed25519Verified,
    });

    const tier = classification?.verification_tier ?? "self_declared_unverified";
    if (tier === "verified_crypto") {
      verifiedCryptoCount += 1;
    } else if (tier === "verified_ip") {
      verifiedIpCount += 1;
    } else {
      unverifiedCount += 1;
    }

    enrichedEvents.push({
      ...event,
      site_id: ingestKey.site_id,
      bot_id: classification?.bot.id ?? event.bot_id,
      bot_category: classification?.bot.category ?? event.bot_category,
      verification_tier: tier,
      spoof_suspected: classification?.spoof_suspected ?? false,
    });
  }

  const blobPayload: StoredBlobPayload = {
    kind: "bot_batch",
    collector: collector ?? "unknown",
    events: enrichedEvents,
  };

  // Single JSON blob row per batch — ZERO secondary indexes on raw_event_batches.
  await c.env.DB.prepare(
    "INSERT INTO raw_event_batches (org_id, site_id, ts_ms, event_count, payload_json) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(
      ingestKey.org_id,
      ingestKey.site_id,
      Date.now(),
      enrichedEvents.length,
      JSON.stringify(blobPayload),
    )
    .run();

  return c.json(
    {
      accepted: enrichedEvents.length,
      batch_stored: true,
      verification_summary: {
        verified_crypto: verifiedCryptoCount,
        verified_ip: verifiedIpCount,
        self_declared_unverified: unverifiedCount,
      },
    },
    202,
  );
});

app.post("/v1/ingest/client", async (c) => {
  const publicToken = c.req.header("x-atg-public-token");
  const publicKey = await verifyPublicToken(c.env.ATG_KV, publicToken, c.req.header("origin"));
  if (!publicKey) {
    return c.json({ error: "unauthorized" }, 401);
  }

  const rawBody = await c.req.text();
  if (utf8ByteLength(rawBody) >= MAX_INGEST_BATCH_BYTES) {
    return c.json(
      {
        error: "payload_too_large",
        max_bytes: MAX_INGEST_BATCH_BYTES,
      },
      413,
    );
  }

  const parsedJson = parseJsonSafely(rawBody);
  if (!parsedJson.ok) {
    return c.json({ error: "invalid_json" }, 400);
  }

  const parsedEvent = ClientVisitEventSchema.safeParse(parsedJson.data);
  if (!parsedEvent.success) {
    return c.json(
      {
        error: "invalid_client_event",
        issues: parsedEvent.error.issues.map((issue) => issue.message),
      },
      400,
    );
  }

  const quota = await checkOrgQuota(c.env.ATG_KV, publicKey.org_id, 1);
  if (!quota.allowed) {
    return c.json(
      {
        error: "monthly_event_quota_exceeded",
        used: quota.used,
        cap: quota.cap,
      },
      429,
    );
  }

  const blobPayload: StoredBlobPayload = {
    kind: "client_visit",
    event: parsedEvent.data,
  };

  await c.env.DB.prepare(
    "INSERT INTO raw_event_batches (org_id, site_id, ts_ms, event_count, payload_json) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(publicKey.org_id, publicKey.site_id, Date.now(), 1, JSON.stringify(blobPayload))
    .run();

  return c.json({ accepted: 1, atg_ref: parsedEvent.data.atg_ref }, 202);
});

export default {
  fetch: app.fetch,
  scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): void {
    ctx.waitUntil(runRollupCron(env));
  },
};
