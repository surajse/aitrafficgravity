import type { AuditReport, GravityScoreBreakdown } from "@aitrafficgravity/shared";
import {
  AuditReportSchema,
  DEFAULT_AUDITOR_USER_AGENT,
  sumGravityScoreBreakdown,
} from "@aitrafficgravity/shared";

import type { HtmlAnalysisResult } from "./markdown-estimator.js";
import type { RobotsAnalysis } from "./robots-analyzer.js";

export interface ScoreComputationInput {
  url: string;
  auditedAt: string;
  statusCode: number;
  supportsMarkdownNegotiation: boolean;
  hasLlmsTxt: boolean;
  hasMcpManifest: boolean;
  robots: RobotsAnalysis;
  html: HtmlAnalysisResult;
  auditorUserAgent?: string;
}

/**
 * Computes the deterministic 0-100 Gravity Readiness Score rubric defined in
 * docs/blueprint/04_MVP_90_DAY_EXECUTION_SPEC.md Section 2:
 * - Bot Policy Clarity: 25 pts (10 reachable robots + 10 split + 5 Content-Signal)
 * - Non-JS Crawlability: 25 pts (25 if >500 chars non-SPA, 0 if empty SPA shell)
 * - Token Efficiency: 20 pts (10 Accept: text/markdown + 10 scaled by savings ratio)
 * - Structured Semantic Markup: 20 pts (12 JSON-LD + 5 canonical+OG + 3 llms.txt)
 * - Agent Actionability: 10 pts (5 /.well-known/mcp + 5 WebMCP markers)
 */
export function computeGravityScoreBreakdown(input: {
  robots: RobotsAnalysis;
  html: HtmlAnalysisResult;
  supportsMarkdownNegotiation: boolean;
  hasLlmsTxt: boolean;
  hasMcpManifest: boolean;
}): GravityScoreBreakdown {
  let botPolicy = 0;
  if (input.robots.reachable) {
    botPolicy += 10;
  }
  if (input.robots.has_explicit_search_vs_training_split) {
    botPolicy += 10;
  }
  if (input.robots.content_signal_present) {
    botPolicy += 5;
  }

  let crawlability = 0;
  if (input.html.is_spa_shell || input.html.visible_text_chars < 150) {
    crawlability = 0;
  } else if (input.html.visible_text_chars > 500) {
    crawlability = 25;
  } else {
    crawlability = 10;
  }

  let tokenEfficiency = 0;
  if (input.supportsMarkdownNegotiation) {
    tokenEfficiency += 10;
  }
  tokenEfficiency += Math.max(0, Math.min(10, Math.round(input.html.savings_ratio * 10)));

  let semanticMarkup = 0;
  if (input.html.has_json_ld) {
    semanticMarkup += 12;
  }
  if (input.html.has_canonical && input.html.has_open_graph) {
    semanticMarkup += 5;
  }
  if (input.hasLlmsTxt) {
    semanticMarkup += 3;
  }

  let agentActionability = 0;
  if (input.hasMcpManifest) {
    agentActionability += 5;
  }
  if (input.html.has_webmcp_markers) {
    agentActionability += 5;
  }

  return {
    bot_policy_clarity: botPolicy,
    non_js_crawlability: crawlability,
    token_efficiency: tokenEfficiency,
    structured_semantic_markup: semanticMarkup,
    agent_actionability: agentActionability,
  };
}

export function buildAuditReport(input: ScoreComputationInput): AuditReport {
  const breakdown = computeGravityScoreBreakdown(input);
  const score = sumGravityScoreBreakdown(breakdown);
  const recommendations: string[] = [];

  if (!input.robots.reachable) {
    recommendations.push("Publish a reachable /robots.txt defining AI crawler policies.");
  } else if (!input.robots.has_explicit_search_vs_training_split) {
    recommendations.push(
      "Separate search/RAG indexers (OAI-SearchBot, PerplexityBot) from training crawlers (GPTBot, ClaudeBot, Google-Extended).",
    );
  }
  if (!input.robots.content_signal_present) {
    recommendations.push("Add a Content-Signal HTTP response header for agent policy clarity.");
  }
  if (input.html.is_spa_shell) {
    recommendations.push(
      "Enable SSR or static prerendering: non-JS AI crawlers currently see an empty SPA shell.",
    );
  }
  if (!input.supportsMarkdownNegotiation) {
    recommendations.push("Serve clean text/markdown when clients send Accept: text/markdown.");
  }
  if (!input.html.has_json_ld) {
    recommendations.push("Add valid application/ld+json Schema.org structured data.");
  }
  if (!input.hasMcpManifest) {
    recommendations.push("Expose a /.well-known/mcp manifest for agent discovery.");
  }

  return AuditReportSchema.parse({
    url: input.url,
    audited_at: input.auditedAt,
    auditor_user_agent: input.auditorUserAgent ?? DEFAULT_AUDITOR_USER_AGENT,
    score,
    score_breakdown: breakdown,
    robots: {
      reachable: input.robots.reachable,
      content_signal_present: input.robots.content_signal_present,
      google_extended_note: input.robots.google_extended_note,
      bots: input.robots.bots,
    },
    crawlability: {
      is_spa_shell: input.html.is_spa_shell,
      visible_text_chars: input.html.visible_text_chars,
      status_code: input.statusCode,
    },
    tokens: {
      supports_markdown_negotiation: input.supportsMarkdownNegotiation,
      html_bytes: input.html.html_bytes,
      markdown_bytes: input.html.markdown_bytes,
      estimated_html_tokens: input.html.estimated_html_tokens,
      estimated_markdown_tokens: input.html.estimated_markdown_tokens,
      savings_ratio: input.html.savings_ratio,
    },
    semantic_markup: {
      has_json_ld: input.html.has_json_ld,
      has_canonical: input.html.has_canonical,
      has_open_graph: input.html.has_open_graph,
      has_llms_txt: input.hasLlmsTxt,
    },
    agent_actionability: {
      has_mcp_manifest: input.hasMcpManifest,
      has_webmcp_markers: input.html.has_webmcp_markers,
    },
    recommendations,
  });
}
