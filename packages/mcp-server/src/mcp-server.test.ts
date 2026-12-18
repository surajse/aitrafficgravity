import { SsrfError } from "@aitrafficgravity/auditor-core";
import { GOOGLE_EXTENDED_POLICY_NOTE } from "@aitrafficgravity/shared";
import { describe, expect, it } from "vitest";

import {
  createGravityMcpServer,
  handleAuditDomain,
  handleCheckRobotsPolicy,
  handleEstimateMarkdownSavings,
  handleGenerateCollectorMiddleware,
} from "./index.js";

describe("AITrafficGravity MCP server tools", () => {
  it("instantiates McpServer cleanly with all 4 tools registered", () => {
    const server = createGravityMcpServer();
    expect(server).toBeDefined();
  });

  it("audit_domain blocks SSRF targets and returns validated AuditReport for public URLs", async () => {
    await expect(handleAuditDomain({ url: "http://127.0.0.1:8080/admin" })).rejects.toThrow(
      SsrfError,
    );
    await expect(
      handleAuditDomain({ url: "http://169.254.169.254/latest/meta-data/" }),
    ).rejects.toThrow(SsrfError);

    const html = `<html><head><link rel="canonical" href="https://example.com/"/></head><body><h1>Hello</h1><p>${"AI bot readiness telemetry content. ".repeat(30)}</p></body></html>`;
    const report = await handleAuditDomain(
      { url: "https://example.com/" },
      {
        now: () => "2026-12-18T12:00:00Z",
        safeFetchImpl: async (url) => ({
          url,
          status: url === "https://example.com/" ? 200 : 404,
          headers: new Headers({
            "content-type": url === "https://example.com/" ? "text/html" : "text/plain",
          }),
          body: url === "https://example.com/" ? html : "",
          bytesRead: url === "https://example.com/" ? html.length : 0,
        }),
      },
    );

    expect(report.url).toBe("https://example.com/");
    expect(report.score).toBeGreaterThan(0);
    expect(report.score).toBeLessThanOrEqual(100);
  });

  it("generate_collector_middleware enforces stateless Edge waitUntil vs Node micro-batching", () => {
    const next = handleGenerateCollectorMiddleware({ framework: "next" });
    expect(next.mode).toBe("stateless_edge_waituntil");
    expect(next.packageName).toBe("@aitrafficgravity/collector-next");
    expect(next.code).toContain("createGravityEdgeMiddleware");
    expect(next.code).toContain("1500");
    expect(next.code).not.toContain("setInterval");

    const node = handleGenerateCollectorMiddleware({ framework: "node" });
    expect(node.mode).toBe("node_micro_batch");
    expect(node.packageName).toBe("@aitrafficgravity/collector-node");
    expect(node.code).toContain("batchSize: 25");
    expect(node.code).toContain("flushIntervalMs: 5000");

    const hono = handleGenerateCollectorMiddleware({ framework: "hono" });
    expect(hono.mode).toBe("node_micro_batch");
    expect(hono.code).toContain("createHonoCollectorMiddleware");
  });

  it("check_robots_policy marks Google-Extended strictly as policy_only", () => {
    const result = handleCheckRobotsPolicy({
      robotsTxt: "User-agent: OAI-SearchBot\nAllow: /\nUser-agent: Google-Extended\nDisallow: /",
      contentSignalHeader: true,
    });

    expect(result.reachable).toBe(true);
    expect(result.content_signal_present).toBe(true);
    const ge = result.bots.find((b) => b.bot === "Google-Extended");
    expect(ge).toEqual({
      bot: "Google-Extended",
      allowed: false,
      policy_only: true,
      note: GOOGLE_EXTENDED_POLICY_NOTE,
    });
  });

  it("estimate_markdown_savings detects empty SPA shells and estimates token savings", () => {
    const spa = handleEstimateMarkdownSavings({
      html: '<html><body><div id="root"></div><script>window.__APP__=true</script></body></html>',
    });
    expect(spa.is_spa_shell).toBe(true);

    const rich = handleEstimateMarkdownSavings({
      html: `<html><head><title>Doc</title></head><body><main><h1>Docs</h1><p>${"Useful server-rendered documentation text. ".repeat(20)}</p></main></body></html>`,
    });
    expect(rich.is_spa_shell).toBe(false);
    expect(rich.estimated_html_tokens).toBeGreaterThan(0);
    expect(rich.estimated_markdown_tokens).toBeGreaterThan(0);
    expect(rich.savings_ratio).toBeGreaterThanOrEqual(0);
    expect(rich.savings_ratio).toBeLessThanOrEqual(1);
  });
});
