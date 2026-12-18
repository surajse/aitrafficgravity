import { z } from "zod";

export const GRAVITY_SCORE_MAX = 100;
export const GRAVITY_RUBRIC_MAX = {
  bot_policy_clarity: 25,
  non_js_crawlability: 25,
  token_efficiency: 20,
  structured_semantic_markup: 20,
  agent_actionability: 10,
} as const;

export const DEFAULT_AUDITOR_USER_AGENT = "AITrafficGravity-Auditor/1.0";
export const GOOGLE_EXTENDED_POLICY_NOTE =
  "Google-Extended is a robots.txt directive only and never appears as an HTTP User-Agent.";

export const GravityScoreBreakdownSchema = z.object({
  bot_policy_clarity: z.int().min(0).max(GRAVITY_RUBRIC_MAX.bot_policy_clarity),
  non_js_crawlability: z.int().min(0).max(GRAVITY_RUBRIC_MAX.non_js_crawlability),
  token_efficiency: z.int().min(0).max(GRAVITY_RUBRIC_MAX.token_efficiency),
  structured_semantic_markup: z.int().min(0).max(GRAVITY_RUBRIC_MAX.structured_semantic_markup),
  agent_actionability: z.int().min(0).max(GRAVITY_RUBRIC_MAX.agent_actionability),
});
export type GravityScoreBreakdown = z.infer<typeof GravityScoreBreakdownSchema>;

export const RobotsBotStatusSchema = z.object({
  bot: z.string().min(1).max(64),
  allowed: z.boolean(),
  policy_only: z.boolean().default(false),
  note: z.string().max(256).optional(),
});
export type RobotsBotStatus = z.infer<typeof RobotsBotStatusSchema>;

export function sumGravityScoreBreakdown(breakdown: GravityScoreBreakdown): number {
  return (
    breakdown.bot_policy_clarity +
    breakdown.non_js_crawlability +
    breakdown.token_efficiency +
    breakdown.structured_semantic_markup +
    breakdown.agent_actionability
  );
}

export const AuditReportSchema = z
  .object({
    id: z.string().min(1).max(128).optional(),
    url: z
      .url()
      .refine(
        (u) => u.startsWith("http://") || u.startsWith("https://"),
        "Audit URL must use http:// or https://",
      ),
    audited_at: z.iso.datetime({ offset: true }),
    auditor_user_agent: z.string().min(1).max(128).default(DEFAULT_AUDITOR_USER_AGENT),
    score: z.int().min(0).max(GRAVITY_SCORE_MAX),
    score_breakdown: GravityScoreBreakdownSchema,
    robots: z.object({
      reachable: z.boolean(),
      content_signal_present: z.boolean(),
      google_extended_note: z.string().min(1).max(256).default(GOOGLE_EXTENDED_POLICY_NOTE),
      bots: z.array(RobotsBotStatusSchema),
    }),
    crawlability: z.object({
      is_spa_shell: z.boolean(),
      visible_text_chars: z.int().min(0),
      status_code: z.int().min(100).max(599),
    }),
    tokens: z.object({
      supports_markdown_negotiation: z.boolean(),
      html_bytes: z.int().min(0),
      markdown_bytes: z.int().min(0),
      estimated_html_tokens: z.int().min(0),
      estimated_markdown_tokens: z.int().min(0),
      savings_ratio: z.number().min(0).max(1),
    }),
    semantic_markup: z.object({
      has_json_ld: z.boolean(),
      has_canonical: z.boolean(),
      has_open_graph: z.boolean(),
      has_llms_txt: z.boolean(),
    }),
    agent_actionability: z.object({
      has_mcp_manifest: z.boolean(),
      has_webmcp_markers: z.boolean(),
    }),
    recommendations: z.array(z.string().min(1).max(500)).default([]),
  })
  .superRefine((report, ctx) => {
    const expectedTotal = sumGravityScoreBreakdown(report.score_breakdown);
    if (report.score !== expectedTotal) {
      ctx.addIssue({
        code: "custom",
        message: `AuditReport score (${report.score}) must equal the sum of score_breakdown (${expectedTotal}).`,
        input: report.score,
        path: ["score"],
      });
    }
  });
export type AuditReport = z.infer<typeof AuditReportSchema>;
