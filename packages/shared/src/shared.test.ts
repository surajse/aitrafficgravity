import { describe, expect, it } from "vitest";

import {
  AuditReportSchema,
  BatchIngestPayloadSchema,
  BotCategorySchema,
  BotEdgeEventSchema,
  BotPolicyConfigSchema,
  BotPolicyRuleSchema,
  BotVerificationTierSchema,
  ClientVisitEventSchema,
  GOOGLE_EXTENDED_POLICY_NOTE,
  MAX_INGEST_BATCH_BYTES,
  MAX_INGEST_BATCH_EVENTS,
  PLAN_LIMITS,
  PlanLimitsSchema,
  PlanTierSchema,
  sumGravityScoreBreakdown,
  utf8ByteLength,
} from "./index.js";

const validBotEvent = {
  event_id: "evt_01",
  timestamp: "2026-12-18T12:00:00Z",
  path: "/pricing",
  method: "GET" as const,
  status: 200,
  bytes_served: 4096,
  latency_ms: 14.5,
  user_agent: "GPTBot/1.2 (+https://openai.com/gptbot)",
  bot_id: "gptbot",
  bot_category: "training_crawler" as const,
  verification_tier: "verified_ip" as const,
  robots_policy_violation: false,
  markdown_served: true,
  est_tokens_saved: 820,
  content_type: "text/markdown",
  collector: "next" as const,
};

const validAuditReport = {
  id: "aud_123",
  url: "https://example.com",
  audited_at: "2026-12-18T12:00:00Z",
  score: 80,
  score_breakdown: {
    bot_policy_clarity: 20,
    non_js_crawlability: 25,
    token_efficiency: 15,
    structured_semantic_markup: 15,
    agent_actionability: 5,
  },
  robots: {
    reachable: true,
    content_signal_present: false,
    bots: [
      { bot: "GPTBot", allowed: true, policy_only: false },
      {
        bot: "Google-Extended",
        allowed: false,
        policy_only: true,
        note: GOOGLE_EXTENDED_POLICY_NOTE,
      },
    ],
  },
  crawlability: {
    is_spa_shell: false,
    visible_text_chars: 2400,
    status_code: 200,
  },
  tokens: {
    supports_markdown_negotiation: true,
    html_bytes: 24_000,
    markdown_bytes: 4_800,
    estimated_html_tokens: 6_000,
    estimated_markdown_tokens: 1_200,
    savings_ratio: 0.8,
  },
  semantic_markup: {
    has_json_ld: true,
    has_canonical: true,
    has_open_graph: true,
    has_llms_txt: false,
  },
  agent_actionability: {
    has_mcp_manifest: true,
    has_webmcp_markers: false,
  },
  recommendations: ["Add Content-Signal response header."],
};

describe("bot enums and policies", () => {
  it("accepts all canonical verification tiers, categories, and policy rules", () => {
    for (const tier of ["verified_crypto", "verified_ip", "self_declared_unverified"]) {
      expect(BotVerificationTierSchema.parse(tier)).toBe(tier);
    }
    for (const category of [
      "training_crawler",
      "search_rag_indexer",
      "user_action_fetcher",
      "undeclared_scraper",
    ]) {
      expect(BotCategorySchema.parse(category)).toBe(category);
    }
    for (const action of ["allow_free", "serve_markdown", "throttle", "block", "require_x402"]) {
      expect(BotPolicyRuleSchema.parse(action)).toBe(action);
    }
  });

  it("rejects invalid enum values and non-relative policy path patterns", () => {
    expect(BotVerificationTierSchema.safeParse("verified_magic").success).toBe(false);
    expect(BotCategorySchema.safeParse("unknown_bot").success).toBe(false);
    expect(BotPolicyRuleSchema.safeParse("captcha").success).toBe(false);

    const badPolicy = BotPolicyConfigSchema.safeParse({
      path_pattern: "pricing",
      bot_id: "gptbot",
      action: "serve_markdown",
    });
    expect(badPolicy.success).toBe(false);
  });

  it("applies defaults to valid BotPolicyConfig", () => {
    const parsed = BotPolicyConfigSchema.parse({
      path_pattern: "/docs/*",
      bot_id: "*",
      action: "serve_markdown",
    });
    expect(parsed.enabled).toBe(true);
    expect(parsed.priority).toBe(100);
  });
});

describe("BotEdgeEventSchema", () => {
  it("parses ISO datetime and epoch ms timestamps and strips unknown PII keys", () => {
    const parsed = BotEdgeEventSchema.parse({
      ...validBotEvent,
      client_ip: "203.0.113.42",
      email: "visitor@example.com",
      cookie: "session=secret",
    });

    expect(parsed.path).toBe("/pricing");
    expect("client_ip" in parsed).toBe(false);
    expect("email" in parsed).toBe(false);
    expect("cookie" in parsed).toBe(false);

    const withEpoch = BotEdgeEventSchema.parse({
      ...validBotEvent,
      timestamp: 1_766_059_200_000,
    });
    expect(withEpoch.timestamp).toBe(1_766_059_200_000);
  });

  it("rejects negative byte/token counts, invalid status codes, and bad paths", () => {
    expect(BotEdgeEventSchema.safeParse({ ...validBotEvent, bytes_served: -1 }).success).toBe(
      false,
    );
    expect(BotEdgeEventSchema.safeParse({ ...validBotEvent, est_tokens_saved: -10 }).success).toBe(
      false,
    );
    expect(BotEdgeEventSchema.safeParse({ ...validBotEvent, latency_ms: -5 }).success).toBe(false);
    expect(BotEdgeEventSchema.safeParse({ ...validBotEvent, status: 99 }).success).toBe(false);
    expect(BotEdgeEventSchema.safeParse({ ...validBotEvent, status: 600 }).success).toBe(false);
    expect(BotEdgeEventSchema.safeParse({ ...validBotEvent, path: "pricing" }).success).toBe(false);
  });

  it("rejects timezone-less local timestamps and minute-only ISO strings", () => {
    expect(
      BotEdgeEventSchema.safeParse({ ...validBotEvent, timestamp: "2026-12-18T12:00:00" }).success,
    ).toBe(false);
    expect(
      BotEdgeEventSchema.safeParse({ ...validBotEvent, timestamp: "2026-12-18T12:00Z" }).success,
    ).toBe(false);
  });
});

describe("ClientVisitEventSchema", () => {
  it("accepts valid non-PII atg_ref tokens and strips unknown keys", () => {
    const parsed = ClientVisitEventSchema.parse({
      atg_ref: "atg_r_0123456789abcdef",
      timestamp: "2026-12-18T12:00:00+05:30",
      landing_path: "/features",
      referrer_origin: "https://chatgpt.com",
      ai_engine: "chatgpt",
      attribution_type: "observed_explicit",
      confidence_score: 1,
      raw_ip: "198.51.100.7",
    });

    expect(parsed.atg_ref).toBe("atg_r_0123456789abcdef");
    expect("raw_ip" in parsed).toBe(false);
  });

  it("rejects malformed atg_ref tokens and out-of-range confidence scores", () => {
    const base = {
      timestamp: "2026-12-18T12:00:00Z",
      landing_path: "/",
      attribution_type: "probabilistic_dark_ai" as const,
    };

    expect(ClientVisitEventSchema.safeParse({ ...base, atg_ref: "atg_r_short" }).success).toBe(
      false,
    );
    expect(
      ClientVisitEventSchema.safeParse({ ...base, atg_ref: "atg_r_0123456789ABCDEF" }).success,
    ).toBe(false);
    expect(
      ClientVisitEventSchema.safeParse({ ...base, atg_ref: "bad_0123456789abcdef" }).success,
    ).toBe(false);
    expect(
      ClientVisitEventSchema.safeParse({
        ...base,
        atg_ref: "atg_r_0123456789abcdef",
        confidence_score: 1.5,
      }).success,
    ).toBe(false);
  });
});

describe("BatchIngestPayloadSchema", () => {
  it("accepts a batch of exactly 50 valid events under 64 KB", () => {
    const events = Array.from({ length: MAX_INGEST_BATCH_EVENTS }, (_, idx) => ({
      ...validBotEvent,
      event_id: `evt_${idx}`,
    }));
    const parsed = BatchIngestPayloadSchema.parse({
      site_token: "atg_ing_test",
      collector: "node",
      events,
    });
    expect(parsed.events).toHaveLength(MAX_INGEST_BATCH_EVENTS);
    expect(utf8ByteLength(JSON.stringify(parsed))).toBeLessThan(MAX_INGEST_BATCH_BYTES);
  });

  it("rejects empty batches and batches with more than 50 events", () => {
    expect(BatchIngestPayloadSchema.safeParse({ events: [] }).success).toBe(false);

    const tooMany = Array.from({ length: MAX_INGEST_BATCH_EVENTS + 1 }, (_, idx) => ({
      ...validBotEvent,
      event_id: `evt_${idx}`,
    }));
    expect(BatchIngestPayloadSchema.safeParse({ events: tooMany }).success).toBe(false);
  });

  it("rejects serialized batches >= 64 KB including multibyte UTF-8 payloads", () => {
    // Each "中" character is 3 UTF-8 bytes (1 JS UTF-16 code unit).
    // 48 events * 500 chars = 24,000 JS chars (< 64K chars), but 72,000 UTF-8 bytes (> 64 KB).
    const multibytePath = `/${"中".repeat(499)}`;
    const events = Array.from({ length: 48 }, (_, idx) => ({
      ...validBotEvent,
      event_id: `evt_mb_${idx}`,
      path: multibytePath,
    }));

    const jsLength = JSON.stringify({ events }).length;
    const byteLength = utf8ByteLength(JSON.stringify({ events }));
    expect(jsLength).toBeLessThan(MAX_INGEST_BATCH_BYTES);
    expect(byteLength).toBeGreaterThanOrEqual(MAX_INGEST_BATCH_BYTES);

    const result = BatchIngestPayloadSchema.safeParse({ events });
    expect(result.success).toBe(false);
  });

  it("strips unknown keys from nested events before measuring batch size", () => {
    const parsed = BatchIngestPayloadSchema.parse({
      extra_envelope_key: "strip-me",
      events: [
        {
          ...validBotEvent,
          client_ip: "127.0.0.1",
        },
      ],
    });
    expect("extra_envelope_key" in parsed).toBe(false);
    expect("client_ip" in (parsed.events[0] ?? {})).toBe(false);
  });
});

describe("AuditReportSchema", () => {
  it("parses a valid report and defaults auditor_user_agent and Google-Extended note", () => {
    const parsed = AuditReportSchema.parse(validAuditReport);
    expect(parsed.score).toBe(sumGravityScoreBreakdown(parsed.score_breakdown));
    expect(parsed.auditor_user_agent).toBe("AITrafficGravity-Auditor/1.0");
    expect(parsed.robots.google_extended_note).toBe(GOOGLE_EXTENDED_POLICY_NOTE);
  });

  it("rejects scores outside 0..100, rubric overflows, and breakdown mismatches", () => {
    expect(
      AuditReportSchema.safeParse({
        ...validAuditReport,
        score: 101,
      }).success,
    ).toBe(false);

    expect(
      AuditReportSchema.safeParse({
        ...validAuditReport,
        score: 81,
      }).success,
    ).toBe(false);

    expect(
      AuditReportSchema.safeParse({
        ...validAuditReport,
        score: 86,
        score_breakdown: {
          ...validAuditReport.score_breakdown,
          bot_policy_clarity: 26,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects non-http(s) audit URLs", () => {
    expect(
      AuditReportSchema.safeParse({
        ...validAuditReport,
        url: "javascript:alert(1)",
      }).success,
    ).toBe(false);

    expect(
      AuditReportSchema.safeParse({
        ...validAuditReport,
        url: "ftp://example.com/file",
      }).success,
    ).toBe(false);
  });
});

describe("PLAN_LIMITS", () => {
  it("validates every canonical PRD plan tier against PlanLimitsSchema", () => {
    for (const tier of PlanTierSchema.options) {
      const parsed = PlanLimitsSchema.parse(PLAN_LIMITS[tier]);
      expect(parsed.tier).toBe(tier);
    }

    expect(PLAN_LIMITS.community.price_monthly_usd).toBe(0);
    expect(PLAN_LIMITS.starter.price_monthly_usd).toBe(49);
    expect(PLAN_LIMITS.pro.price_monthly_usd).toBe(99);
    expect(PLAN_LIMITS.agency.price_monthly_usd).toBe(299);
    expect(PLAN_LIMITS.enterprise.price_monthly_usd).toBe(799);
    expect(PLAN_LIMITS.enterprise.max_sites).toBeNull();
  });
});
