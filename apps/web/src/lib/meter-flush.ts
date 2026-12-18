import { timingSafeEqual } from "node:crypto";
import type { EventInput } from "dodopayments/resources/usage-events";
import { and, eq, gte, isNotNull } from "drizzle-orm";
import { NextResponse } from "next/server";

import { botRollups15m, createDbClient, organizations } from "@/db";
import { createDodoClient } from "@/lib/dodo";

export const DODO_INGEST_MAX_BATCH = 1000;
export const STALE_CLAMP_THRESHOLD_MS = 50 * 60 * 1000; // 50 minutes
export const STALE_CLAMP_TARGET_OFFSET_MS = 60 * 1000; // now - 60s
export const FUTURE_REJECT_THRESHOLD_MS = 5 * 60 * 1000; // +5 minutes

/**
 * Hostinger Business 15-minute Node.js cron command.
 * Strictly < 255 chars and contains ZERO `%` characters.
 */
export const HOSTINGER_CRON_COMMAND =
  "/opt/alt/alt-nodejs22/root/bin/node --env-file=/home/uXXXX/domains/aitrafficgravity.com/hbuilds/config/.env /home/uXXXX/domains/aitrafficgravity.com/hbuilds/current/nodejs/scripts/flush-dodo-meters.js";

export interface RawMeterEvent {
  eventId: string;
  customerId: string;
  eventName: string;
  value: number;
  occurredAt: Date;
  metadata?: Record<string, string | number | boolean>;
}

export interface FlushMetersResult {
  batchesSent: number;
  eventsAccepted: number;
  clampedCount: number;
  batchSizes: number[];
}

export function verifyCronSecret(
  authorizationHeader: string | null,
  expectedSecret: string | undefined,
): boolean {
  if (!expectedSecret || expectedSecret.length === 0 || !authorizationHeader) {
    return false;
  }
  const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim());
  const supplied = match?.[1];
  if (!supplied) {
    return false;
  }
  const a = Buffer.from(supplied, "utf8");
  const b = Buffer.from(expectedSecret, "utf8");
  if (a.byteLength !== b.byteLength) {
    return false;
  }
  return timingSafeEqual(a, b);
}

/**
 * Normalizes raw meter events to satisfy Dodo `/events/ingest` invariants:
 * - Deterministic idempotent `event_id` (deduplicated within batch)
 * - Strictly numeric `metadata.value` (never strings)
 * - Clamps stale timestamps (>50m old -> now - 60s with `late_flush: true`)
 * - Rejects timestamps >5m in the future
 * - Chunks into batches of at most 1,000 events
 */
export function prepareDodoMeterBatches(
  events: readonly RawMeterEvent[],
  now: Date = new Date(),
): { batches: EventInput[][]; clampedCount: number } {
  const nowMs = now.getTime();
  const seenIds = new Set<string>();
  const normalized: EventInput[] = [];
  let clampedCount = 0;

  for (const event of events) {
    if (seenIds.has(event.eventId)) {
      continue;
    }
    if (typeof event.value !== "number" || !Number.isFinite(event.value) || event.value < 0) {
      throw new Error(`Meter event "${event.eventId}" must have a finite numeric value >= 0.`);
    }

    const eventMs = event.occurredAt.getTime();
    if (eventMs - nowMs > FUTURE_REJECT_THRESHOLD_MS) {
      throw new Error(
        `Meter event "${event.eventId}" timestamp is more than 5 minutes in the future.`,
      );
    }

    let finalMs = eventMs;
    let lateFlush = false;
    if (nowMs - eventMs > STALE_CLAMP_THRESHOLD_MS) {
      finalMs = nowMs - STALE_CLAMP_TARGET_OFFSET_MS;
      lateFlush = true;
      clampedCount += 1;
    }

    seenIds.add(event.eventId);
    normalized.push({
      event_id: event.eventId,
      customer_id: event.customerId,
      event_name: event.eventName,
      timestamp: new Date(finalMs).toISOString(),
      metadata: {
        ...event.metadata,
        value: event.value,
        ...(lateFlush ? { late_flush: true } : {}),
      },
    });
  }

  const batches: EventInput[][] = [];
  for (let i = 0; i < normalized.length; i += DODO_INGEST_MAX_BATCH) {
    batches.push(normalized.slice(i, i + DODO_INGEST_MAX_BATCH));
  }

  return { batches, clampedCount };
}

export async function flushDodoMeters(
  events: readonly RawMeterEvent[],
  deps: {
    now?: Date;
    ingestFn?: (events: EventInput[]) => Promise<{ ingested_count: number }>;
  } = {},
): Promise<FlushMetersResult> {
  const { batches, clampedCount } = prepareDodoMeterBatches(events, deps.now ?? new Date());
  if (batches.length === 0) {
    return { batchesSent: 0, eventsAccepted: 0, clampedCount: 0, batchSizes: [] };
  }

  const ingestFn =
    deps.ingestFn ??
    (async (chunk: EventInput[]) => {
      const client = createDodoClient();
      return client.usageEvents.ingest({ events: chunk });
    });

  let eventsAccepted = 0;
  const batchSizes: number[] = [];

  for (const batch of batches) {
    batchSizes.push(batch.length);
    const res = await ingestFn(batch);
    eventsAccepted += res.ingested_count;
  }

  return {
    batchesSent: batches.length,
    eventsAccepted,
    clampedCount,
    batchSizes,
  };
}

export interface RollupMeterRow {
  orgId: string;
  siteId: string;
  bucketStart: Date;
  requestCount: number;
  dodoCustomerId: string;
}

/**
 * Aggregates multiple `bot_rollups_15m` rows (per bot/path/status) within the
 * same `(orgId, siteId, bucketStart)` bucket into one idempotent meter event
 * so within-batch `event_id` deduplication never drops traffic counts.
 */
export function aggregateRollupMeterRows(rows: readonly RollupMeterRow[]): RawMeterEvent[] {
  const grouped = new Map<string, RawMeterEvent>();

  for (const row of rows) {
    const bucketMs = row.bucketStart.getTime();
    const eventId = `edge_${row.orgId}_${row.siteId}_${bucketMs}`;
    const existing = grouped.get(eventId);
    if (existing) {
      existing.value += row.requestCount;
      continue;
    }
    grouped.set(eventId, {
      eventId,
      customerId: row.dodoCustomerId,
      eventName: "ai.edge.events",
      value: row.requestCount,
      occurredAt: row.bucketStart,
      metadata: {
        org_id: row.orgId,
        site_id: row.siteId,
      },
    });
  }

  return Array.from(grouped.values());
}

/**
 * Queries recent `bot_rollups_15m` rows for paying Dodo customers from Neon
 * Postgres and aggregates them per `(orgId, siteId, bucketStart)` bucket.
 */
export async function loadPendingMeterEvents(now: Date = new Date()): Promise<RawMeterEvent[]> {
  const db = createDbClient();
  const windowStart = new Date(now.getTime() - 20 * 60 * 1000);

  const rows = await db
    .select({
      orgId: botRollups15m.orgId,
      siteId: botRollups15m.siteId,
      bucketStart: botRollups15m.bucketStart,
      requestCount: botRollups15m.requestCount,
      dodoCustomerId: organizations.dodoCustomerId,
    })
    .from(botRollups15m)
    .innerJoin(organizations, eq(organizations.id, botRollups15m.orgId))
    .where(
      and(gte(botRollups15m.bucketStart, windowStart), isNotNull(organizations.dodoCustomerId)),
    );

  const eligible = rows.filter((row): row is RollupMeterRow => Boolean(row.dodoCustomerId));
  return aggregateRollupMeterRows(eligible);
}

export function createCronFlushHandler(
  deps: {
    cronSecret?: string;
    loadPendingEvents?: () => Promise<RawMeterEvent[]>;
    ingestFn?: (events: EventInput[]) => Promise<{ ingested_count: number }>;
    now?: () => Date;
  } = {},
) {
  return async function handleCronFlush(request: Request): Promise<NextResponse> {
    const expectedSecret = deps.cronSecret ?? process.env.CRON_SECRET;
    if (!verifyCronSecret(request.headers.get("authorization"), expectedSecret)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const now = deps.now?.() ?? new Date();
    const loadPending = deps.loadPendingEvents ?? (() => loadPendingMeterEvents(now));

    try {
      const pendingEvents = await loadPending();
      const summary = await flushDodoMeters(pendingEvents, {
        now,
        ingestFn: deps.ingestFn,
      });
      return NextResponse.json(summary, { status: 200 });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Meter flush failed.";
      return NextResponse.json({ error: message }, { status: 500 });
    }
  };
}
