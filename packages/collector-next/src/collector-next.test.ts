import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

import { describe, expect, it, vi } from "vitest";

import type { EdgeFetchEventLike, EdgeRequestLike } from "./index.js";
import { createGravityEdgeMiddleware, DEFAULT_EDGE_TIMEOUT_MS, sendEdgeBeacon } from "./index.js";

function makeReq(url: string, headers: Record<string, string>, method = "GET"): EdgeRequestLike {
  const lower = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    url,
    method,
    headers: {
      get(name: string) {
        return lower.get(name.toLowerCase()) ?? null;
      },
    },
  };
}

function makeEventCollector(): { event: EdgeFetchEventLike; promises: Promise<unknown>[] } {
  const promises: Promise<unknown>[] = [];
  return {
    promises,
    event: {
      waitUntil(promise: Promise<unknown>) {
        promises.push(promise);
      },
    },
  };
}

describe("collector-next (stateless edge waitUntil beacon)", () => {
  it("dispatches 1 non-blocking waitUntil beacon per matched AI bot with zero IP PII in body", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("ok", { status: 202 }));
    const middleware = createGravityEdgeMiddleware({
      apiKey: "atg_ing_edge_test",
      ingestUrl: "https://ingest.example.com/",
      fetchImpl: fetchMock,
    });

    const { event, promises } = makeEventCollector();
    const req = makeReq("https://customer.example/pricing?plan=pro", {
      "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2)",
      accept: "text/markdown, text/html",
      "cf-connecting-ip": "20.171.206.42",
    });

    middleware(req, event);
    expect(promises).toHaveLength(1);
    await Promise.all(promises);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://ingest.example.com/v1/ingest/batch");
    expect(init?.method).toBe("POST");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const reqHeaders = (init?.headers ?? {}) as Record<string, string>;
    expect(reqHeaders.authorization).toBe("Bearer atg_ing_edge_test");
    expect(reqHeaders["x-atg-source-ip"]).toBe("20.171.206.42");

    const rawBody = String(init?.body);
    expect(rawBody).not.toContain("20.171.206.42");
    const parsed = JSON.parse(rawBody) as {
      collector: string;
      events: Array<Record<string, unknown>>;
    };
    expect(parsed.collector).toBe("next");
    expect(parsed.events).toHaveLength(1);
    expect(parsed.events[0]).toMatchObject({
      path: "/pricing",
      method: "GET",
      bot_id: "gptbot",
      bot_category: "training_crawler",
      markdown_served: true,
      collector: "next",
    });
  });

  it("skips normal browsers, Google-Extended, and filtered paths", () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("ok", { status: 202 }));
    const middleware = createGravityEdgeMiddleware({
      apiKey: "atg_ing_edge_test",
      fetchImpl: fetchMock,
      shouldTrackPath: (p) => !p.startsWith("/_next/"),
    });

    const { event, promises } = makeEventCollector();
    middleware(
      makeReq("https://site.example/", { "user-agent": "Mozilla/5.0 Chrome/131.0" }),
      event,
    );
    middleware(makeReq("https://site.example/", { "user-agent": "Google-Extended/1.0" }), event);
    middleware(
      makeReq("https://site.example/_next/static/app.js", { "user-agent": "GPTBot/1.2" }),
      event,
    );

    expect(promises).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails open when fetch rejects, throws synchronously, or onError throws", async () => {
    const errors: unknown[] = [];
    const rejectingFetch = vi.fn<typeof fetch>(async () => {
      throw new Error("network down");
    });

    await expect(
      sendEdgeBeacon(
        {
          apiKey: "atg_ing_edge_test",
          fetchImpl: rejectingFetch,
          onError: (err) => {
            errors.push(err);
            throw new Error("callback boom");
          },
        },
        {
          timestamp: new Date().toISOString(),
          path: "/",
          method: "GET",
          status: 200,
          bytes_served: 0,
          user_agent: "GPTBot/1.2",
          bot_id: "gptbot",
          bot_category: "training_crawler",
          markdown_served: false,
          collector: "next",
        },
      ),
    ).resolves.toBeUndefined();
    expect(errors).toHaveLength(1);

    const syncThrowFetch = vi.fn<typeof fetch>(() => {
      throw new Error("sync boom");
    });
    await expect(
      sendEdgeBeacon(
        { apiKey: "atg_ing_edge_test", fetchImpl: syncThrowFetch },
        {
          timestamp: new Date().toISOString(),
          path: "/",
          method: "GET",
          status: 200,
          bytes_served: 0,
          user_agent: "ClaudeBot/1.0",
          bot_id: "claudebot",
          bot_category: "training_crawler",
          markdown_served: false,
          collector: "next",
        },
      ),
    ).resolves.toBeUndefined();
  });

  it("keeps default timeout at 1500ms, uses zero timers, and stays well under 15 KB gzipped", () => {
    expect(DEFAULT_EDGE_TIMEOUT_MS).toBe(1500);
    const srcPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "index.ts");
    const src = readFileSync(srcPath, "utf8");
    expect(src).not.toMatch(/\bsetInterval\b|\bsetTimeout\b/);
    expect(src).not.toMatch(/from\s+["']node:/);

    const gzBytes = gzipSync(Buffer.from(src, "utf8")).byteLength;
    expect(gzBytes).toBeLessThan(15 * 1024);
  });
});
