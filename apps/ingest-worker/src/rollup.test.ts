import { describe, expect, it } from "vitest";

import type { AggregatedBotRollup, AttributionSessionRow, RawEventBatchRow } from "./rollup.js";
import {
  aggregateBotRollups,
  buildR2ArchiveKey,
  derivePathGroup,
  deriveStatusClass,
  floorTo15MinBucket,
  gunzipToText,
  gzipNdjson,
  runRollupCron,
} from "./rollup.js";
import type { Env, StoredBlobPayload } from "./types.js";

function createTestHarness(initialRows: RawEventBatchRow[]) {
  const rows = [...initialRows];
  const kvStore = new Map<string, string>();
  const r2Store = new Map<
    string,
    { bytes: Uint8Array; contentType?: string; contentEncoding?: string }
  >();
  const neonRollups = new Map<string, AggregatedBotRollup>();
  const neonSessions = new Map<string, AttributionSessionRow>();

  const ATG_KV = {
    async get(key: string) {
      return kvStore.get(key) ?? null;
    },
    async put(key: string, value: string) {
      kvStore.set(key, value);
    },
    async delete(key: string) {
      kvStore.delete(key);
    },
  } as unknown as KVNamespace;

  const ARCHIVE_BUCKET = {
    async put(
      key: string,
      value: Uint8Array,
      opts?: { httpMetadata?: { contentType?: string; contentEncoding?: string } },
    ) {
      r2Store.set(key, {
        bytes: value,
        contentType: opts?.httpMetadata?.contentType,
        contentEncoding: opts?.httpMetadata?.contentEncoding,
      });
    },
  } as unknown as R2Bucket;

  const DB = {
    prepare(sql: string) {
      return {
        bind(...params: unknown[]) {
          return {
            async all<T>() {
              if (sql.includes("SELECT id, org_id")) {
                const limit = Number(params[0] ?? 100);
                return { results: rows.slice(0, limit) as unknown as T[] };
              }
              return { results: [] as T[] };
            },
            async run() {
              if (sql.startsWith("DELETE FROM raw_event_batches")) {
                const ids = new Set(params.map((p) => Number(p)));
                for (let i = rows.length - 1; i >= 0; i -= 1) {
                  const row = rows[i];
                  if (row && ids.has(row.id)) {
                    rows.splice(i, 1);
                  }
                }
              }
              return { success: true };
            },
          };
        },
      };
    },
  } as unknown as D1Database;

  const env: Env = { DB, ARCHIVE_BUCKET, ATG_KV };

  const applyRollups = async (batchRollups: AggregatedBotRollup[]) => {
    for (const r of batchRollups) {
      const k = [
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
      const existing = neonRollups.get(k);
      if (existing) {
        existing.request_count += r.request_count;
        existing.bytes_served += r.bytes_served;
        existing.est_tokens_saved += r.est_tokens_saved;
      } else {
        neonRollups.set(k, { ...r });
      }
    }
  };

  const applySessions = async (sessions: AttributionSessionRow[]) => {
    for (const s of sessions) {
      if (!neonSessions.has(s.atg_ref)) {
        neonSessions.set(s.atg_ref, { ...s });
      }
    }
  };

  return {
    env,
    rows,
    kvStore,
    r2Store,
    neonRollups,
    neonSessions,
    applyRollups,
    applySessions,
  };
}

function makeBotBatchRow(id: number, tsMs: number): RawEventBatchRow {
  const payload: StoredBlobPayload = {
    kind: "bot_batch",
    collector: "next",
    events: [
      {
        event_id: `e_${id}_1`,
        timestamp: tsMs,
        path: "/blog/hello-world?ref=foo",
        method: "GET",
        status: 200,
        bytes_served: 1200,
        user_agent: "GPTBot/1.2",
        bot_id: "gptbot",
        bot_category: "training_crawler",
        verification_tier: "verified_ip",
        robots_policy_violation: false,
        markdown_served: true,
        est_tokens_saved: 300,
        spoof_suspected: false,
      },
      {
        event_id: `e_${id}_2`,
        timestamp: tsMs + 1000,
        path: "/blog/another-post",
        method: "GET",
        status: 200,
        bytes_served: 800,
        user_agent: "GPTBot/1.2",
        bot_id: "gptbot",
        bot_category: "training_crawler",
        verification_tier: "verified_ip",
        robots_policy_violation: false,
        markdown_served: true,
        est_tokens_saved: 200,
        spoof_suspected: false,
      },
    ],
  };

  return {
    id,
    org_id: "org_1",
    site_id: "site_1",
    ts_ms: tsMs,
    event_count: 2,
    payload_json: JSON.stringify(payload),
  };
}

function makeClientVisitRow(id: number, tsMs: number): RawEventBatchRow {
  const payload: StoredBlobPayload = {
    kind: "client_visit",
    event: {
      atg_ref: "atg_r_0123456789abcdef",
      timestamp: tsMs,
      landing_path: "/pricing",
      referrer_origin: "https://chatgpt.com",
      ai_engine: "chatgpt",
      attribution_type: "observed_explicit",
      confidence_score: 1,
    },
  };
  return {
    id,
    org_id: "org_1",
    site_id: "site_1",
    ts_ms: tsMs,
    event_count: 1,
    payload_json: JSON.stringify(payload),
  };
}

describe("rollup pure helpers", () => {
  it("floors timestamps to UTC 15-minute buckets", () => {
    const ts = Date.parse("2026-12-18T14:27:43.912Z");
    expect(floorTo15MinBucket(ts)).toBe("2026-12-18T14:15:00.000Z");

    const exact = Date.parse("2026-12-18T14:30:00.000Z");
    expect(floorTo15MinBucket(exact)).toBe("2026-12-18T14:30:00.000Z");
  });

  it("normalizes path groups and HTTP status classes", () => {
    expect(derivePathGroup("/")).toBe("/");
    expect(derivePathGroup("/pricing?utm_source=chatgpt")).toBe("/pricing");
    expect(derivePathGroup("/Blog/My-Post#top")).toBe("/blog/*");
    expect(derivePathGroup("/docs/v1/quickstart")).toBe("/docs/*");

    expect(deriveStatusClass(101)).toBe("1xx");
    expect(deriveStatusClass(200)).toBe("2xx");
    expect(deriveStatusClass(304)).toBe("3xx");
    expect(deriveStatusClass(429)).toBe("4xx");
    expect(deriveStatusClass(502)).toBe("5xx");
  });

  it("builds partitioned R2 archive keys", () => {
    const ts = Date.parse("2026-01-05T08:09:10.000Z");
    expect(buildR2ArchiveKey("org_1", "site_9", ts)).toBe(
      `logs/org_1/site_9/2026/01/05/${ts}.ndjson.gz`,
    );
  });

  it("round-trips gzipped NDJSON via standard Web CompressionStream", async () => {
    const lines = [
      JSON.stringify({ event: 1, path: "/docs" }),
      JSON.stringify({ event: 2, path: "/pricing" }),
    ];
    const compressed = await gzipNdjson(lines);
    expect(compressed.byteLength).toBeGreaterThan(0);
    // Gzip magic bytes: 0x1f 0x8b
    expect(compressed[0]).toBe(0x1f);
    expect(compressed[1]).toBe(0x8b);

    const text = await gunzipToText(compressed);
    expect(text).toBe(lines.join("\n"));
  });

  it("aggregates matching bot events into a single 15-min rollup and extracts 7-day sessions", () => {
    const ts = Date.parse("2026-12-18T14:17:00.000Z");
    const result = aggregateBotRollups([makeBotBatchRow(1, ts), makeClientVisitRow(2, ts)]);

    expect(result.rollups).toHaveLength(1);
    expect(result.rollups[0]).toMatchObject({
      org_id: "org_1",
      site_id: "site_1",
      bucket_start: "2026-12-18T14:15:00.000Z",
      bot_id: "gptbot",
      path_group: "/blog/*",
      status_class: "2xx",
      request_count: 2,
      bytes_served: 2000,
      est_tokens_saved: 500,
    });

    expect(result.sessions).toHaveLength(1);
    expect(result.sessions[0]?.atg_ref).toBe("atg_r_0123456789abcdef");
    expect(result.sessions[0]?.ai_engine).toBe("chatgpt");
    const deltaMs =
      Date.parse(result.sessions[0]?.expires_at ?? "") -
      Date.parse(result.sessions[0]?.first_seen_at ?? "");
    expect(deltaMs).toBe(7 * 24 * 60 * 60 * 1000);
    expect(result.ndjsonLines).toHaveLength(3);
  });
});

describe("runRollupCron reliability & idempotency", () => {
  it("archives gzipped NDJSON, upserts rollups + sessions, and deletes D1 rows", async () => {
    const ts = Date.parse("2026-12-18T14:17:00.000Z");
    const harness = createTestHarness([makeBotBatchRow(1, ts), makeClientVisitRow(2, ts)]);

    const summary = await runRollupCron(harness.env, {
      upsertBotRollups: harness.applyRollups,
      upsertAttributionSessions: harness.applySessions,
    });

    expect(summary.fetchedBatches).toBe(2);
    expect(summary.processedBatches).toBe(2);
    expect(summary.deletedBatches).toBe(2);
    expect(summary.rollupsUpserted).toBe(1);
    expect(summary.sessionsUpserted).toBe(1);
    expect(harness.rows).toHaveLength(0);
    expect(harness.r2Store.size).toBe(1);

    const archiveEntry = [...harness.r2Store.values()][0];
    expect(archiveEntry?.contentType).toBe("application/x-ndjson");
    expect(archiveEntry?.contentEncoding).toBe("gzip");
    const unpacked = await gunzipToText(archiveEntry?.bytes ?? new Uint8Array());
    expect(unpacked.split("\n")).toHaveLength(3);
  });

  it("is strictly idempotent when re-run on already-processed batch rows (zero double-counting)", async () => {
    const ts = Date.parse("2026-12-18T14:17:00.000Z");
    const originalRows = [makeBotBatchRow(10, ts)];
    const harness = createTestHarness(originalRows);

    // First run succeeds and marks batch 10 done in KV.
    const first = await runRollupCron(harness.env, {
      upsertBotRollups: harness.applyRollups,
      upsertAttributionSessions: harness.applySessions,
    });
    expect(first.processedBatches).toBe(1);

    // Simulate a crash before D1 DELETE completed: re-insert the exact same row.
    harness.rows.push(makeBotBatchRow(10, ts));

    const second = await runRollupCron(harness.env, {
      upsertBotRollups: harness.applyRollups,
      upsertAttributionSessions: harness.applySessions,
    });
    expect(second.processedBatches).toBe(0);
    expect(second.skippedAlreadyProcessed).toBe(1);
    expect(second.deletedBatches).toBe(1);
    expect(harness.rows).toHaveLength(0);

    const stored = [...harness.neonRollups.values()][0];
    expect(stored?.request_count).toBe(2);
    expect(stored?.bytes_served).toBe(2000);
    expect(stored?.est_tokens_saved).toBe(500);
  });

  it("leaves D1 rows untouched when R2 upload or Neon upsert fails", async () => {
    const ts = Date.parse("2026-12-18T14:17:00.000Z");
    const r2FailHarness = createTestHarness([makeBotBatchRow(1, ts)]);
    r2FailHarness.env.ARCHIVE_BUCKET = {
      async put() {
        throw new Error("R2 unavailable");
      },
    } as unknown as R2Bucket;

    await expect(
      runRollupCron(r2FailHarness.env, {
        upsertBotRollups: r2FailHarness.applyRollups,
        upsertAttributionSessions: r2FailHarness.applySessions,
      }),
    ).rejects.toThrow(/R2 unavailable/);
    expect(r2FailHarness.rows).toHaveLength(1);
    expect(r2FailHarness.neonRollups.size).toBe(0);

    const neonFailHarness = createTestHarness([makeBotBatchRow(2, ts)]);
    await expect(
      runRollupCron(neonFailHarness.env, {
        upsertBotRollups: async () => {
          throw new Error("Neon timeout");
        },
        upsertAttributionSessions: neonFailHarness.applySessions,
      }),
    ).rejects.toThrow(/Neon timeout/);
    expect(neonFailHarness.rows).toHaveLength(1);
    expect(neonFailHarness.kvStore.size).toBe(0);
  });
});
