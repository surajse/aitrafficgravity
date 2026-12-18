import type { AuditReport } from "@aitrafficgravity/shared";
import { GOOGLE_EXTENDED_POLICY_NOTE } from "@aitrafficgravity/shared";
import { describe, expect, it, vi } from "vitest";

import { createAuditPostHandler } from "./audit-handler.js";
import type { AuditCacheStore, StoredAuditRecord } from "./audit-service.js";
import { AUDIT_CACHE_TTL_MS, deriveAuditCacheId } from "./audit-service.js";
import type { AuditRateLimiter } from "./rate-limit.js";

function makeReport(url = "https://example.com/"): AuditReport {
  return {
    url,
    audited_at: "2026-12-18T12:00:00Z",
    auditor_user_agent: "AITrafficGravity-Auditor/1.0",
    score: 75,
    score_breakdown: {
      bot_policy_clarity: 20,
      non_js_crawlability: 25,
      token_efficiency: 10,
      structured_semantic_markup: 15,
      agent_actionability: 5,
    },
    robots: {
      reachable: true,
      content_signal_present: false,
      google_extended_note: GOOGLE_EXTENDED_POLICY_NOTE,
      bots: [],
    },
    crawlability: {
      is_spa_shell: false,
      visible_text_chars: 1800,
      status_code: 200,
    },
    tokens: {
      supports_markdown_negotiation: false,
      html_bytes: 12000,
      markdown_bytes: 3000,
      estimated_html_tokens: 3000,
      estimated_markdown_tokens: 750,
      savings_ratio: 0.75,
    },
    semantic_markup: {
      has_json_ld: true,
      has_canonical: true,
      has_open_graph: false,
      has_llms_txt: true,
    },
    agent_actionability: {
      has_mcp_manifest: true,
      has_webmcp_markers: false,
    },
    recommendations: [],
  };
}

function createInMemoryStore(): {
  store: AuditCacheStore;
  records: Map<string, StoredAuditRecord>;
} {
  const records = new Map<string, StoredAuditRecord>();
  return {
    records,
    store: {
      async getValidCached(normalizedUrl: string, now: Date) {
        for (const rec of records.values()) {
          if (rec.normalizedUrl === normalizedUrl && rec.expiresAt > now) {
            return rec;
          }
        }
        return null;
      },
      async getById(id: string) {
        return records.get(id) ?? null;
      },
      async save(record: StoredAuditRecord) {
        records.set(record.id, record);
      },
    },
  };
}

function createAllowLimiter(): AuditRateLimiter {
  return {
    async check() {
      return { success: true, limit: 5, remaining: 4, reset: 1_766_100_000 };
    },
  };
}

describe("POST /api/audit handler", () => {
  it("rejects invalid JSON, empty URLs, and SSRF targets with 400", async () => {
    const { store } = createInMemoryStore();
    const auditFn = vi.fn(async (url: string) => makeReport(url));
    const POST = createAuditPostHandler({
      store,
      auditFn,
      rateLimiter: createAllowLimiter(),
    });

    const badJson = await POST(
      new Request("http://localhost:3000/api/audit", {
        method: "POST",
        body: "{bad",
      }),
    );
    expect(badJson.status).toBe(400);

    const emptyUrl = await POST(
      new Request("http://localhost:3000/api/audit", {
        method: "POST",
        body: JSON.stringify({ url: "   " }),
      }),
    );
    expect(emptyUrl.status).toBe(400);

    for (const ssrfUrl of [
      "http://127.0.0.1:8080/",
      "http://169.254.169.254/latest/meta-data/",
      "file:///etc/passwd",
    ]) {
      const res = await POST(
        new Request("http://localhost:3000/api/audit", {
          method: "POST",
          body: JSON.stringify({ url: ssrfUrl }),
        }),
      );
      expect(res.status, `Expected 400 for ${ssrfUrl}`).toBe(400);
    }
    expect(auditFn).not.toHaveBeenCalled();
  });

  it("returns 429 with rate-limit headers when Upstash rate limit is exceeded", async () => {
    const { store } = createInMemoryStore();
    const auditFn = vi.fn(async (url: string) => makeReport(url));
    const POST = createAuditPostHandler({
      store,
      auditFn,
      rateLimiter: {
        async check() {
          return { success: false, limit: 5, remaining: 0, reset: 1_766_100_000 };
        },
      },
    });

    const res = await POST(
      new Request("http://localhost:3000/api/audit", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.5" },
        body: JSON.stringify({ url: "https://example.com" }),
      }),
    );
    expect(res.status).toBe(429);
    expect(res.headers.get("X-RateLimit-Limit")).toBe("5");
    expect(res.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(auditFn).not.toHaveBeenCalled();
  });

  it("persists fresh audit reports with deterministic ID & 10-min TTL and serves cache hits", async () => {
    const { store, records } = createInMemoryStore();
    const baseTime = new Date("2026-12-18T12:00:00Z");
    const auditFn = vi.fn(async (url: string) => makeReport(url));

    const firstPost = createAuditPostHandler({
      store,
      auditFn,
      rateLimiter: createAllowLimiter(),
      now: () => baseTime,
    });

    const r1 = await firstPost(
      new Request("http://localhost:3000/api/audit", {
        method: "POST",
        body: JSON.stringify({ url: "example.com" }),
      }),
    );
    expect(r1.status).toBe(200);
    const data1 = (await r1.json()) as { id: string; cached: boolean; report: AuditReport };
    expect(data1.id).toBe(deriveAuditCacheId("https://example.com/"));
    expect(data1.cached).toBe(false);
    expect(auditFn).toHaveBeenCalledTimes(1);

    const saved = records.get(data1.id);
    expect(saved?.expiresAt.getTime()).toBe(baseTime.getTime() + AUDIT_CACHE_TTL_MS);

    // 5 minutes later -> cache hit (no extra auditFn call).
    const cachedPost = createAuditPostHandler({
      store,
      auditFn,
      rateLimiter: createAllowLimiter(),
      now: () => new Date(baseTime.getTime() + 5 * 60 * 1000),
    });
    const r2 = await cachedPost(
      new Request("http://localhost:3000/api/audit", {
        method: "POST",
        body: JSON.stringify({ url: "https://example.com/" }),
      }),
    );
    const data2 = (await r2.json()) as { id: string; cached: boolean };
    expect(r2.status).toBe(200);
    expect(data2.cached).toBe(true);
    expect(auditFn).toHaveBeenCalledTimes(1);

    // 11 minutes later -> cache expired (re-audits).
    const expiredPost = createAuditPostHandler({
      store,
      auditFn,
      rateLimiter: createAllowLimiter(),
      now: () => new Date(baseTime.getTime() + 11 * 60 * 1000),
    });
    const r3 = await expiredPost(
      new Request("http://localhost:3000/api/audit", {
        method: "POST",
        body: JSON.stringify({ url: "https://example.com/" }),
      }),
    );
    const data3 = (await r3.json()) as { id: string; cached: boolean };
    expect(data3.cached).toBe(false);
    expect(auditFn).toHaveBeenCalledTimes(2);
  });

  it("maps upstream fetch errors to 502 Bad Gateway", async () => {
    const { store } = createInMemoryStore();
    const POST = createAuditPostHandler({
      store,
      auditFn: async () => {
        throw new Error("ECONNRESET");
      },
      rateLimiter: createAllowLimiter(),
    });

    const res = await POST(
      new Request("http://localhost:3000/api/audit", {
        method: "POST",
        body: JSON.stringify({ url: "https://unreachable.example" }),
      }),
    );
    expect(res.status).toBe(502);
  });
});
