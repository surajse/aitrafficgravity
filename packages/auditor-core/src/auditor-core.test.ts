import { AuditReportSchema, GOOGLE_EXTENDED_POLICY_NOTE } from "@aitrafficgravity/shared";
import { describe, expect, it } from "vitest";

import {
  analyzeHtmlDocument,
  analyzeRobotsTxt,
  auditUrl,
  createPinnedSafeLookup,
  DEFAULT_MAX_BODY_BYTES,
  isBlockedIp,
  SsrfError,
  safeFetch,
  sanitizeAuditUrl,
} from "./index.js";

describe("SSRF guard — IP block matrix & URL sanitization", () => {
  it("blocks all private, loopback, link-local, CGNAT, ULA, multicast, and mapped IPv6 addresses", () => {
    const blockedIps = [
      "0.0.0.0",
      "127.0.0.1",
      "127.255.255.254",
      "10.0.0.1",
      "172.16.5.4",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "192.0.2.1",
      "198.18.0.1",
      "224.0.0.1",
      "::",
      "::1",
      "[::1]",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "fe80::1%eth0",
      "ff02::1",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
      "::ffff:10.0.0.1",
      "not-an-ip",
    ];
    for (const ip of blockedIps) {
      expect(isBlockedIp(ip), `Expected blocked IP: ${ip}`).toBe(true);
    }

    expect(isBlockedIp("93.184.216.34")).toBe(false);
    expect(isBlockedIp("1.1.1.1")).toBe(false);
    expect(isBlockedIp("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
  });

  it("blocks disallowed protocols, credentials, localhost, and private IP literals; strips fragments", () => {
    expect(() => sanitizeAuditUrl("file:///etc/passwd")).toThrow(SsrfError);
    expect(() => sanitizeAuditUrl("ftp://example.com")).toThrow(SsrfError);
    expect(() => sanitizeAuditUrl("javascript:alert(1)")).toThrow(SsrfError);
    expect(() => sanitizeAuditUrl("https://user:pass@example.com/")).toThrow(SsrfError);
    expect(() => sanitizeAuditUrl("http://localhost:3000")).toThrow(SsrfError);
    expect(() => sanitizeAuditUrl("http://sub.localhost")).toThrow(SsrfError);
    expect(() => sanitizeAuditUrl("http://127.0.0.1:8080/admin")).toThrow(SsrfError);
    expect(() => sanitizeAuditUrl("http://169.254.169.254/latest/meta-data/")).toThrow(SsrfError);
    expect(() => sanitizeAuditUrl("http://[::1]/")).toThrow(SsrfError);

    const sanitized = sanitizeAuditUrl("https://example.com/docs#section");
    expect(sanitized.toString()).toBe("https://example.com/docs");
  });

  it("pins validated public IPs and rejects DNS rebinding / mixed private records", async () => {
    let callCount = 0;
    const rebindingLookup = createPinnedSafeLookup(async () => {
      callCount += 1;
      if (callCount === 1) {
        return [{ address: "93.184.216.34", family: 4 }];
      }
      return [
        { address: "93.184.216.34", family: 4 },
        { address: "169.254.169.254", family: 4 },
      ];
    });

    const firstResult = await new Promise<{ address: string; family?: number }>((res, rej) => {
      rebindingLookup("rebind.example", undefined, (err, address, family) => {
        if (err) rej(err);
        else res({ address: String(address), family });
      });
    });
    expect(firstResult).toEqual({ address: "93.184.216.34", family: 4 });

    await expect(
      new Promise((res, rej) => {
        rebindingLookup("rebind.example", { all: true }, (err, addrs) => {
          if (err) rej(err);
          else res(addrs);
        });
      }),
    ).rejects.toThrow(/169\.254\.169\.254/);
  });

  it("blocks redirect-to-localhost, enforces honest UA, and caps body stream at 2 MB", async () => {
    let seenUa = "";
    await expect(
      safeFetch("https://public.example/", {
        fetchImpl: async (_url, init) => {
          seenUa = (init.headers as Record<string, string>)["user-agent"] ?? "";
          return new Response(null, {
            status: 302,
            headers: { location: "http://127.0.0.1/secret" },
          });
        },
      }),
    ).rejects.toThrow(SsrfError);
    expect(seenUa).toContain("AITrafficGravity-Auditor/1.0");

    // Exceed max redirects
    await expect(
      safeFetch("https://public.example/0", {
        maxRedirects: 2,
        fetchImpl: async (url) =>
          new Response(null, {
            status: 302,
            headers: { location: `${url}-next` },
          }),
      }),
    ).rejects.toThrow(/maximum redirect limit/);

    // Exceed 2 MB streamed body cap without Content-Length header
    const oversizedStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(DEFAULT_MAX_BODY_BYTES + 1024));
        controller.close();
      },
    });
    await expect(
      safeFetch("https://public.example/huge", {
        fetchImpl: async () => new Response(oversizedStream, { status: 200 }),
      }),
    ).rejects.toThrow(/exceeded maximum allowed size/);
  });
});

describe("robots-analyzer", () => {
  it("detects explicit search vs training split and marks Google-Extended policy_only", () => {
    const robots = `
      User-agent: OAI-SearchBot
      Allow: /

      User-agent: PerplexityBot
      Allow: /

      User-agent: GPTBot
      Disallow: /

      User-agent: Google-Extended
      Disallow: /
    `;

    const analysis = analyzeRobotsTxt(robots, true, true);
    expect(analysis.reachable).toBe(true);
    expect(analysis.content_signal_present).toBe(true);
    expect(analysis.has_explicit_search_vs_training_split).toBe(true);
    expect(analysis.blanket_blocks_search_bots).toBe(false);

    const gpt = analysis.bots.find((b) => b.bot === "GPTBot");
    const oai = analysis.bots.find((b) => b.bot === "OAI-SearchBot");
    const ge = analysis.bots.find((b) => b.bot === "Google-Extended");
    expect(gpt?.allowed).toBe(false);
    expect(oai?.allowed).toBe(true);
    expect(ge).toEqual({
      bot: "Google-Extended",
      allowed: false,
      policy_only: true,
      note: GOOGLE_EXTENDED_POLICY_NOTE,
    });
  });

  it("flags blanket wildcard block of search bots", () => {
    const analysis = analyzeRobotsTxt("User-agent: *\nDisallow: /", true, false);
    expect(analysis.blanket_blocks_search_bots).toBe(true);
    expect(analysis.has_explicit_search_vs_training_split).toBe(false);
  });
});

describe("markdown-estimator & auditUrl scoring rubric", () => {
  it("detects empty SPA shells and scores them near 0", async () => {
    const spaHtml = `<!doctype html><html><head><title>App</title></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const htmlStats = analyzeHtmlDocument(spaHtml);
    expect(htmlStats.is_spa_shell).toBe(true);
    expect(htmlStats.visible_text_chars).toBeLessThan(150);

    const report = await auditUrl("https://spa.example/", {
      now: () => "2026-12-18T12:00:00Z",
      safeFetchImpl: async (url) => {
        if (url === "https://spa.example/") {
          return {
            url,
            status: 200,
            headers: new Headers({ "content-type": "text/html" }),
            body: spaHtml,
            bytesRead: spaHtml.length,
          };
        }
        return {
          url,
          status: 404,
          headers: new Headers({ "content-type": "text/plain" }),
          body: "",
          bytesRead: 0,
        };
      },
    });

    expect(AuditReportSchema.parse(report)).toEqual(report);
    expect(report.crawlability.is_spa_shell).toBe(true);
    expect(report.score_breakdown.non_js_crawlability).toBe(0);
    expect(report.score_breakdown.bot_policy_clarity).toBe(0);
    expect(report.score_breakdown.structured_semantic_markup).toBe(0);
    expect(report.score_breakdown.agent_actionability).toBe(0);
    expect(report.score).toBeLessThanOrEqual(10);
  });

  it("scores a fully agent-ready site high across every deterministic rubric dimension", async () => {
    const richParagraph =
      "AI Traffic Gravity provides deterministic edge bot telemetry, Dark-AI attribution, and clean Markdown interfaces for modern web applications. ".repeat(
        10,
      );
    const richHtml = `<!doctype html>
      <html>
        <head>
          <link rel="canonical" href="https://ready.example/" />
          <meta property="og:title" content="Ready Site" />
          <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Ready"}</script>
        </head>
        <body>
          <main toolname="search_docs">
            <h1>Agent-Ready Documentation</h1>
            <p>${richParagraph}</p>
            <div class="wrapper"><div class="inner"><span>${"   ".repeat(200)}</span></div></div>
          </main>
        </body>
      </html>`;

    const report = await auditUrl("https://ready.example/", {
      now: () => "2026-12-18T12:00:00Z",
      safeFetchImpl: async (url, opts) => {
        if (url === "https://ready.example/" && opts?.headers?.accept === "text/markdown") {
          return {
            url,
            status: 200,
            headers: new Headers({ "content-type": "text/markdown; charset=utf-8" }),
            body: "# Agent-Ready Documentation\n\nClean markdown.",
            bytesRead: 44,
          };
        }
        if (url === "https://ready.example/") {
          return {
            url,
            status: 200,
            headers: new Headers({
              "content-type": "text/html",
              "content-signal": "search=yes, ai-train=no",
            }),
            body: richHtml,
            bytesRead: richHtml.length,
          };
        }
        if (url.endsWith("/robots.txt")) {
          return {
            url,
            status: 200,
            headers: new Headers({ "content-type": "text/plain" }),
            body: "User-agent: OAI-SearchBot\nAllow: /\nUser-agent: GPTBot\nDisallow: /\n",
            bytesRead: 68,
          };
        }
        if (url.endsWith("/llms.txt")) {
          return {
            url,
            status: 200,
            headers: new Headers({ "content-type": "text/plain" }),
            body: "# Ready Site\n> Docs index",
            bytesRead: 25,
          };
        }
        if (url.endsWith("/.well-known/mcp")) {
          return {
            url,
            status: 200,
            headers: new Headers({ "content-type": "application/json" }),
            body: JSON.stringify({ name: "ready-site" }),
            bytesRead: 21,
          };
        }
        return {
          url,
          status: 404,
          headers: new Headers(),
          body: "",
          bytesRead: 0,
        };
      },
    });

    expect(AuditReportSchema.parse(report)).toEqual(report);
    expect(report.score_breakdown.bot_policy_clarity).toBe(25);
    expect(report.score_breakdown.non_js_crawlability).toBe(25);
    expect(report.score_breakdown.structured_semantic_markup).toBe(20);
    expect(report.score_breakdown.agent_actionability).toBe(10);
    expect(report.score).toBeGreaterThanOrEqual(90);
    expect(report.tokens.supports_markdown_negotiation).toBe(true);
  });
});
