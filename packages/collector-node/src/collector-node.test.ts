import { afterEach, describe, expect, it, vi } from "vitest";

import type { NodeCollectedEvent, NodeResponseLike } from "./index.js";
import {
  createHonoCollectorMiddleware,
  createNodeMiddleware,
  DEFAULT_BATCH_SIZE,
  DEFAULT_FLUSH_INTERVAL_MS,
  GravityBatchCollector,
} from "./index.js";

function makeEvent(idx: number): NodeCollectedEvent {
  return {
    timestamp: "2026-12-18T12:00:00.000Z",
    path: `/docs/${idx}`,
    method: "GET",
    status: 200,
    bytes_served: 512,
    user_agent: "GPTBot/1.2",
    bot_id: "gptbot",
    bot_category: "training_crawler",
    markdown_served: false,
    collector: "node",
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("GravityBatchCollector (Node.js micro-batching)", () => {
  it("batches 25 events into a single fetch call (zero at 24, one at 25)", async () => {
    expect(DEFAULT_BATCH_SIZE).toBe(25);
    expect(DEFAULT_FLUSH_INTERVAL_MS).toBe(5000);

    const fetchMock = vi.fn<typeof fetch>(async () => new Response("ok", { status: 202 }));
    const collector = new GravityBatchCollector({
      apiKey: "atg_ing_node_test",
      ingestUrl: "https://ingest.example.com",
      fetchImpl: fetchMock,
      flushIntervalMs: 60_000,
    });

    for (let i = 0; i < 24; i += 1) {
      collector.enqueue(makeEvent(i));
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(collector.pendingCount).toBe(24);

    collector.enqueue(makeEvent(24));
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      collector: string;
      events: unknown[];
    };
    expect(body.collector).toBe("node");
    expect(body.events).toHaveLength(25);

    await collector.shutdown();
  });

  it("flushes partial batches on the 5-second interval timer", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("ok", { status: 202 }));
    const collector = new GravityBatchCollector({
      apiKey: "atg_ing_node_test",
      fetchImpl: fetchMock,
    });

    collector.enqueue(makeEvent(1));
    collector.enqueue(makeEvent(2));
    expect(fetchMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      events: unknown[];
    };
    expect(body.events).toHaveLength(2);

    await collector.shutdown();
  });

  it("flushes remaining events on graceful shutdown and SIGTERM", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("ok", { status: 202 }));
    const collector = new GravityBatchCollector({
      apiKey: "atg_ing_node_test",
      fetchImpl: fetchMock,
      flushIntervalMs: 60_000,
    });

    const unregister = collector.registerShutdownHook();
    collector.enqueue(makeEvent(1));
    expect(collector.pendingCount).toBe(1);

    process.emit("SIGTERM", "SIGTERM");
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(collector.pendingCount).toBe(0);
    unregister();
  });

  it("bounds buffer memory and fails open when fetch rejects", async () => {
    const errors: unknown[] = [];
    const failingFetch = vi.fn<typeof fetch>(async () => {
      throw new Error("ingest unavailable");
    });

    const collector = new GravityBatchCollector({
      apiKey: "atg_ing_node_test",
      fetchImpl: failingFetch,
      batchSize: 10,
      maxBufferSize: 12,
      flushIntervalMs: 60_000,
      onError: (e) => errors.push(e),
    });

    collector.enqueue(makeEvent(1));
    await expect(collector.flush()).resolves.toBeUndefined();
    expect(errors).toHaveLength(1);
    expect(collector.pendingCount).toBe(0);

    await collector.shutdown();
  });
});

describe("Node & Hono middleware adapters", () => {
  it("Express/Node middleware records matched AI bots on finish and skips browsers / Google-Extended", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("ok", { status: 202 }));
    const mw = createNodeMiddleware({
      apiKey: "atg_ing_node_test",
      fetchImpl: fetchMock,
      flushIntervalMs: 60_000,
    });

    const triggerReq = (ua: string, url = "/pricing?foo=1") => {
      let onFinish: (() => void) | undefined;
      const res: NodeResponseLike = {
        statusCode: 200,
        getHeader(name: string) {
          if (name === "content-type") return "text/markdown";
          if (name === "content-length") return 1234;
          return undefined;
        },
        on(_event, listener) {
          onFinish = listener;
        },
      };
      const next = vi.fn();
      mw({ url, method: "GET", headers: { "user-agent": ua } }, res, next);
      expect(next).toHaveBeenCalledTimes(1);
      onFinish?.();
    };

    triggerReq("Mozilla/5.0 Chrome/131.0");
    triggerReq("Google-Extended/1.0");
    expect(mw.collector.pendingCount).toBe(0);

    triggerReq("Mozilla/5.0 (compatible; ClaudeBot/1.0)");
    expect(mw.collector.pendingCount).toBe(1);

    await mw.collector.shutdown();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      events: Array<Record<string, unknown>>;
    };
    expect(body.events[0]).toMatchObject({
      path: "/pricing",
      bot_id: "claudebot",
      bytes_served: 1234,
      markdown_served: true,
    });
  });

  it("Hono middleware adapter records matched bots and skips non-bots", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("ok", { status: 202 }));
    const mw = createHonoCollectorMiddleware({
      apiKey: "atg_ing_node_test",
      fetchImpl: fetchMock,
      flushIntervalMs: 60_000,
    });

    const runCtx = async (ua: string) => {
      await mw(
        {
          req: {
            path: "/docs",
            method: "GET",
            header: (name) => (name.toLowerCase() === "user-agent" ? ua : undefined),
          },
          res: {
            status: 200,
            headers: {
              get: (name) => (name.toLowerCase() === "content-type" ? "text/html" : null),
            },
          },
        },
        async () => {},
      );
    };

    await runCtx("Mozilla/5.0 Safari/605.1.15");
    await runCtx("Google-Extended/1.0");
    expect(mw.collector.pendingCount).toBe(0);

    await runCtx("PerplexityBot/1.0");
    expect(mw.collector.pendingCount).toBe(1);
    await mw.collector.shutdown();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
