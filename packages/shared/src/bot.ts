import { z } from "zod";

export const BotVerificationTierSchema = z.enum([
  "verified_crypto",
  "verified_ip",
  "self_declared_unverified",
]);
export type BotVerificationTier = z.infer<typeof BotVerificationTierSchema>;

export const BotCategorySchema = z.enum([
  "training_crawler",
  "search_rag_indexer",
  "user_action_fetcher",
  "undeclared_scraper",
]);
export type BotCategory = z.infer<typeof BotCategorySchema>;

export const BotPolicyRuleSchema = z.enum([
  "allow_free",
  "serve_markdown",
  "throttle",
  "block",
  "require_x402",
]);
export type BotPolicyRule = z.infer<typeof BotPolicyRuleSchema>;

export const BotPolicyConfigSchema = z.object({
  id: z.string().min(1).max(128).optional(),
  path_pattern: z
    .string()
    .min(1)
    .max(256)
    .refine((p) => p.startsWith("/"), "path_pattern must start with '/'"),
  bot_id: z.string().min(1).max(64),
  category: BotCategorySchema.optional(),
  action: BotPolicyRuleSchema,
  enabled: z.boolean().default(true),
  priority: z.int().min(0).max(1000).default(100),
  rate_limit_rpm: z.int().min(1).max(100_000).optional(),
  price_usdc_micros: z.int().min(0).optional(),
});
export type BotPolicyConfig = z.infer<typeof BotPolicyConfigSchema>;
