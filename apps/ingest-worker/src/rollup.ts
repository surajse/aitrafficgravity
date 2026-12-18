import type { AttributionType, BotCategory, BotVerificationTier } from "@aitrafficgravity/shared";
import { neon } from "@neondatabase/serverless";

import type { Env, StoredBlobPayload } from "./types.js";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const SEVEN_DAYS_SECONDS = 7 * 24 * 60 * 60;
const DEFAULT_CHUNK_LIMIT = 100;

export interface RawEventBatchRow {
  id: number;
  org_id: string;
  site_id: string;
  ts_ms: number;
  event_count: number;
  payload_json: string;
}

export interface AggregatedBotRollup {
  org_id: string;
  site_id: string;
  bucket_start: string;
  bot_id: string;
  bot_category: BotCategory;
  verification_tier: BotVerificationTier;
  path_group: string;
  status_class: string;
  robots_policy_violation: boolean;
  markdown_served: boolean;
  request_count: number;
  bytes_served: number;
  est_tokens_saved: number;
}

export interface AttributionSessionRow {
  atg_ref: string;
  org_id: string;
  site_id: string;
  ai_engine: string;
  attribution_type: AttributionType;
  landing_path: string;
  first_seen_at: string;
  expires_at: string;
}

export interface AggregationResult {
  rollups: AggregatedBotRollup[];
  sessions: AttributionSessionRow[];
  ndjsonLines: string[];
}

export interface RollupDeps {
  chunkLimit?: number;
  upsertBotRollups?: (rollups: AggregatedBotRollup[]) => Promise<void>;
  upsertAttributionSessions?: (sessions: AttributionSessionRow[]) => Promise<void>;
}

export interface RollupRunSummary {
  fetchedBatches: number;
  processedBatches: number;
  skippedAlreadyProcessed: number;
  deletedBatches: number;
  rollupsUpserted: number;
  sessionsUpserted: number;
  archiveKeysWritten: string[];
}

export function floorTo15MinBucket(timestampMs: number): string {
  const floored = Math.floor(timestampMs / FIFTEEN_MINUTES_MS) * FIFTEEN_MINUTES_MS;
  return new Date(floored).toISOString();
}

export function parseEventTimestampMs(timestamp: number | string, fallbackMs: number): number {
  if (typeof timestamp === "number" && Number.isFinite(timestamp) && timestamp > 0) {
    return timestamp;
  }
  if (typeof timestamp === "string") {
    const parsed = Date.parse(timestamp);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return fallbackMs;
}

export function derivePathGroup(rawPath: string): string {
  const withoutFragment = rawPath.split("#")[0] ?? rawPath;
  const withoutQuery = withoutFragment.split("?")[0] ?? withoutFragment;
  const cleaned = withoutQuery.trim();
  if (cleaned === "" || cleaned === "/") {
    return "/";
  }
  const normalized = cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
  const segments = normalized.split("/").filter((s) => s.length > 0);
  if (segments.length === 0) {
    return "/";
  }
  const first = segments[0]?.toLowerCase() ?? "";
  if (segments.length === 1) {
    return `/${first}`;
  }
  return `/${first}/*`;
}

export function deriveStatusClass(status: number): string {
  if (status >= 100 && status < 200) return "1xx";
  if (status >= 200 && status < 300) return "2xx";
  if (status >= 300 && status < 400) return "3xx";
  if (status >= 400 && status < 500) return "4xx";
  if (status >= 500 && status < 600) return "5xx";
  return "other";
}

export function buildR2ArchiveKey(orgId: string, siteId: string, tsMs: number): string {
  const d = new Date(tsMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `logs/${orgId}/${siteId}/${year}/${month}/${day}/${tsMs}.ndjson.gz`;
}

function buildRollupKey(
  r: Omit<
    AggregatedBotRollup,
    "request_count" | "bytes_served" | "est_tokens_saved" | "bot_category"
  >,
): string {
  return [
    r.org_id,
    r.site_id,
    r.bucket_start,
    r.bot_id,
    r.verification_tier,
    r.path_group,
    r.status_class,
    r.robots_policy_violation ? "1" : "0",
    r.markdown_served ? "1" : "0",
  ].join("|");
}

function buildBatchMarkerKey(row: RawEventBatchRow): string {
  return `rollup_done:${row.org_id}:${row.site_id}:${row.id}:${row.ts_ms}`;
}

export function aggregateBotRollups(rows: readonly RawEventBatchRow[]): AggregationResult {
  const rollupMap = new Map<string, AggregatedBotRollup>();
  const sessionMap = new Map<string, AttributionSessionRow>();
  const ndjsonLines: string[] = [];

  for (const row of rows) {
    let payload: StoredBlobPayload;
    try {
      payload = JSON.parse(row.payload_json) as StoredBlobPayload;
    } catch {
      continue;
    }

    if (payload.kind === "bot_batch" && Array.isArray(payload.events)) {
      for (const event of payload.events) {
        const tsMs = parseEventTimestampMs(event.timestamp, row.ts_ms);
        const bucketStart = floorTo15MinBucket(tsMs);
        const botId = event.bot_id ?? "unclassified";
        const botCategory: BotCategory = event.bot_category ?? "undeclared_scraper";
        const verificationTier: BotVerificationTier =
          event.verification_tier ?? "self_declared_unverified";
        const pathGroup = derivePathGroup(event.path);
        const statusClass = deriveStatusClass(event.status);
        const robotsViolation = event.robots_policy_violation === true;
        const markdownServed = event.markdown_served === true;

        const key = buildRollupKey({
          org_id: row.org_id,
          site_id: row.site_id,
          bucket_start: bucketStart,
          bot_id: botId,
          verification_tier: verificationTier,
          path_group: pathGroup,
          status_class: statusClass,
          robots_policy_violation: robotsViolation,
          markdown_served: markdownServed,
        });

        const existing = rollupMap.get(key);
        if (existing) {
          existing.request_count += 1;
          existing.bytes_served += event.bytes_served ?? 0;
          existing.est_tokens_saved += event.est_tokens_saved ?? 0;
        } else {
          rollupMap.set(key, {
            org_id: row.org_id,
            site_id: row.site_id,
            bucket_start: bucketStart,
            bot_id: botId,
            bot_category: botCategory,
            verification_tier: verificationTier,
            path_group: pathGroup,
            status_class: statusClass,
            robots_policy_violation: robotsViolation,
            markdown_served: markdownServed,
            request_count: 1,
            bytes_served: event.bytes_served ?? 0,
            est_tokens_saved: event.est_tokens_saved ?? 0,
          });
        }

        ndjsonLines.push(
          JSON.stringify({
            kind: "bot_event",
            org_id: row.org_id,
            site_id: row.site_id,
            collector: payload.collector,
            ...event,
          }),
        );
      }
      continue;
    }

    if (payload.kind === "client_visit" && payload.event) {
      const event = payload.event;
      const firstSeenMs = parseEventTimestampMs(event.timestamp, row.ts_ms);
      const session: AttributionSessionRow = {
        atg_ref: event.atg_ref,
        org_id: row.org_id,
        site_id: row.site_id,
        ai_engine: event.ai_engine ?? "unknown",
        attribution_type: event.attribution_type,
        landing_path: event.landing_path,
        first_seen_at: new Date(firstSeenMs).toISOString(),
        expires_at: new Date(firstSeenMs + SEVEN_DAYS_MS).toISOString(),
      };
      if (!sessionMap.has(session.atg_ref)) {
        sessionMap.set(session.atg_ref, session);
      }
      ndjsonLines.push(
        JSON.stringify({
          kind: "client_visit",
          org_id: row.org_id,
          site_id: row.site_id,
          ...event,
        }),
      );
    }
  }

  return {
    rollups: [...rollupMap.values()],
    sessions: [...sessionMap.values()],
    ndjsonLines,
  };
}

async function readStreamToBytes(readable: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = readable.getReader();
  const chunks: Uint8Array[] = [];
  let totalLength = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    chunks.push(value);
    totalLength += value.byteLength;
  }

  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function gzipNdjson(lines: readonly string[]): Promise<Uint8Array> {
  const content = lines.join("\n");
  const sourceBytes = new TextEncoder().encode(content);
  const stream = new Blob([sourceBytes]).stream().pipeThrough(new CompressionStream("gzip"));
  return readStreamToBytes(stream);
}

export async function gunzipToText(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const decompressed = await readStreamToBytes(stream);
  return new TextDecoder().decode(decompressed);
}

function createDefaultNeonUpserters(databaseUrl: string): {
  upsertBotRollups: (rollups: AggregatedBotRollup[]) => Promise<void>;
  upsertAttributionSessions: (sessions: AttributionSessionRow[]) => Promise<void>;
} {
  const sql = neon(databaseUrl);

  return {
    async upsertBotRollups(rollups: AggregatedBotRollup[]) {
      for (const r of rollups) {
        await sql`
          INSERT INTO bot_rollups_15m (
            org_id,
            site_id,
            bucket_start,
            bot_id,
            bot_category,
            verification_tier,
            path_group,
            status_class,
            robots_policy_violation,
            markdown_served,
            request_count,
            bytes_served,
            est_tokens_saved
          ) VALUES (
            ${r.org_id},
            ${r.site_id},
            ${r.bucket_start}::timestamptz,
            ${r.bot_id},
            ${r.bot_category}::bot_category,
            ${r.verification_tier}::bot_verification_tier,
            ${r.path_group},
            ${r.status_class},
            ${r.robots_policy_violation},
            ${r.markdown_served},
            ${r.request_count},
            ${r.bytes_served},
            ${r.est_tokens_saved}
          )
          ON CONFLICT ON CONSTRAINT bot_rollups_15m_bucket_unique
          DO UPDATE SET
            request_count = bot_rollups_15m.request_count + EXCLUDED.request_count,
            bytes_served = bot_rollups_15m.bytes_served + EXCLUDED.bytes_served,
            est_tokens_saved = bot_rollups_15m.est_tokens_saved + EXCLUDED.est_tokens_saved
        `;
      }
    },

    async upsertAttributionSessions(sessions: AttributionSessionRow[]) {
      for (const s of sessions) {
        await sql`
          INSERT INTO attribution_sessions (
            atg_ref,
            org_id,
            site_id,
            ai_engine,
            attribution_type,
            landing_path,
            first_seen_at,
            expires_at
          ) VALUES (
            ${s.atg_ref},
            ${s.org_id},
            ${s.site_id},
            ${s.ai_engine},
            ${s.attribution_type}::attribution_type,
            ${s.landing_path},
            ${s.first_seen_at}::timestamptz,
            ${s.expires_at}::timestamptz
          )
          ON CONFLICT (atg_ref) DO NOTHING
        `;
      }
    },
  };
}

/**
 * Scheduled 5-minute rollup job (Cloudflare Workers Paid, >=30s CPU).
 * Failure-safe order per (org_id, site_id) group:
 *   1. Filter out batch rows already marked done in KV (`rollup_done:...`)
 *   2. Archive raw gzipped NDJSON to R2
 *   3. Upsert aggregated rollups + attribution sessions to Neon Postgres
 *   4. Mark batch keys done in KV (7-day TTL)
 *   5. Delete finalized rows from D1 ONLY after steps 2-4 succeed
 */
export async function runRollupCron(env: Env, deps: RollupDeps = {}): Promise<RollupRunSummary> {
  const limit = deps.chunkLimit ?? DEFAULT_CHUNK_LIMIT;
  const queryResult = await env.DB.prepare(
    "SELECT id, org_id, site_id, ts_ms, event_count, payload_json FROM raw_event_batches ORDER BY id ASC LIMIT ?",
  )
    .bind(limit)
    .all<RawEventBatchRow>();

  const rows = queryResult.results ?? [];
  if (rows.length === 0) {
    return {
      fetchedBatches: 0,
      processedBatches: 0,
      skippedAlreadyProcessed: 0,
      deletedBatches: 0,
      rollupsUpserted: 0,
      sessionsUpserted: 0,
      archiveKeysWritten: [],
    };
  }

  let upsertBotRollups = deps.upsertBotRollups;
  let upsertAttributionSessions = deps.upsertAttributionSessions;
  if (!upsertBotRollups || !upsertAttributionSessions) {
    if (!env.DATABASE_URL) {
      throw new Error("DATABASE_URL secret must be configured on ingest-worker for rollup cron.");
    }
    const defaults = createDefaultNeonUpserters(env.DATABASE_URL);
    upsertBotRollups = upsertBotRollups ?? defaults.upsertBotRollups;
    upsertAttributionSessions = upsertAttributionSessions ?? defaults.upsertAttributionSessions;
  }

  // Group batch rows by (org_id, site_id) for clean R2 partition keys.
  const groups = new Map<string, RawEventBatchRow[]>();
  for (const row of rows) {
    const groupKey = `${row.org_id}\0${row.site_id}`;
    const existing = groups.get(groupKey);
    if (existing) {
      existing.push(row);
    } else {
      groups.set(groupKey, [row]);
    }
  }

  const idsToDelete: number[] = [];
  const archiveKeysWritten: string[] = [];
  let processedBatches = 0;
  let skippedAlreadyProcessed = 0;
  let rollupsUpserted = 0;
  let sessionsUpserted = 0;

  for (const groupRows of groups.values()) {
    const pendingRows: RawEventBatchRow[] = [];
    for (const row of groupRows) {
      const done = await env.ATG_KV.get(buildBatchMarkerKey(row));
      if (done !== null) {
        skippedAlreadyProcessed += 1;
        idsToDelete.push(row.id);
      } else {
        pendingRows.push(row);
      }
    }

    if (pendingRows.length === 0) {
      continue;
    }

    const firstRow = pendingRows[0];
    if (!firstRow) {
      continue;
    }

    const { rollups, sessions, ndjsonLines } = aggregateBotRollups(pendingRows);

    if (ndjsonLines.length > 0) {
      const gzipBytes = await gzipNdjson(ndjsonLines);
      const archiveKey = buildR2ArchiveKey(firstRow.org_id, firstRow.site_id, firstRow.ts_ms);
      await env.ARCHIVE_BUCKET.put(archiveKey, gzipBytes, {
        httpMetadata: {
          contentType: "application/x-ndjson",
          contentEncoding: "gzip",
        },
      });
      archiveKeysWritten.push(archiveKey);
    }

    if (rollups.length > 0) {
      await upsertBotRollups(rollups);
      rollupsUpserted += rollups.length;
    }

    if (sessions.length > 0) {
      await upsertAttributionSessions(sessions);
      sessionsUpserted += sessions.length;
    }

    for (const row of pendingRows) {
      await env.ATG_KV.put(buildBatchMarkerKey(row), "1", {
        expirationTtl: SEVEN_DAYS_SECONDS,
      });
      idsToDelete.push(row.id);
      processedBatches += 1;
    }
  }

  let deletedBatches = 0;
  if (idsToDelete.length > 0) {
    const placeholders = idsToDelete.map(() => "?").join(", ");
    await env.DB.prepare(`DELETE FROM raw_event_batches WHERE id IN (${placeholders})`)
      .bind(...idsToDelete)
      .run();
    deletedBatches = idsToDelete.length;
  }

  return {
    fetchedBatches: rows.length,
    processedBatches,
    skippedAlreadyProcessed,
    deletedBatches,
    rollupsUpserted,
    sessionsUpserted,
    archiveKeysWritten,
  };
}
