import type { AuditReport } from "@aitrafficgravity/shared";
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

export const planTierEnum = pgEnum("plan_tier", [
  "community",
  "starter",
  "pro",
  "agency",
  "enterprise",
]);

export const botCategoryEnum = pgEnum("bot_category", [
  "training_crawler",
  "search_rag_indexer",
  "user_action_fetcher",
  "undeclared_scraper",
]);

export const botVerificationTierEnum = pgEnum("bot_verification_tier", [
  "verified_crypto",
  "verified_ip",
  "self_declared_unverified",
]);

export const botPolicyActionEnum = pgEnum("bot_policy_action", [
  "allow_free",
  "serve_markdown",
  "throttle",
  "block",
  "require_x402",
]);

export const attributionTypeEnum = pgEnum("attribution_type", [
  "observed_explicit",
  "probabilistic_dark_ai",
]);

export const revenueProviderEnum = pgEnum("revenue_provider", ["stripe", "shopify", "dodo"]);

export const flushBatchStatusEnum = pgEnum("flush_batch_status", ["pending", "flushed", "failed"]);

export const orgRoleEnum = pgEnum("org_role", ["owner", "admin", "member"]);

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_user_id_idx").on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("account_user_id_idx").on(table.userId)],
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const organizations = pgTable("organizations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  planTier: planTierEnum("plan_tier").notNull().default("community"),
  dodoCustomerId: text("dodo_customer_id"),
  dodoSubscriptionId: text("dodo_subscription_id"),
  includedEventsMonthly: integer("included_events_monthly").notNull().default(50_000),
  eventSpendCapMultiplier: doublePrecision("event_spend_cap_multiplier").notNull().default(1.5),
  citationCreditsBalance: integer("citation_credits_balance").notNull().default(0),
  whiteLabelDomain: text("white_label_domain").unique(),
  eeLicenseKeyHash: text("ee_license_key_hash"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sites = pgTable(
  "sites",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    domain: text("domain").notNull(),
    publicToken: text("public_token").notNull(),
    ingestSecretHash: text("ingest_secret_hash").notNull(),
    verificationToken: text("verification_token").notNull(),
    agentTwinEnabled: boolean("agent_twin_enabled").notNull().default(false),
    antiCloakingMinParity: doublePrecision("anti_cloaking_min_parity").notNull().default(0.98),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sites_public_token_idx").on(table.publicToken),
    uniqueIndex("sites_org_domain_idx").on(table.orgId, table.domain),
    index("sites_org_id_idx").on(table.orgId),
  ],
);

export const botRollups15m = pgTable(
  "bot_rollups_15m",
  {
    id: serial("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    bucketStart: timestamp("bucket_start", { withTimezone: true }).notNull(),
    botId: text("bot_id").notNull(),
    botCategory: botCategoryEnum("bot_category").notNull(),
    verificationTier: botVerificationTierEnum("verification_tier").notNull(),
    pathGroup: text("path_group").notNull(),
    statusClass: varchar("status_class", { length: 8 }).notNull(),
    robotsPolicyViolation: boolean("robots_policy_violation").notNull().default(false),
    markdownServed: boolean("markdown_served").notNull().default(false),
    requestCount: integer("request_count").notNull().default(0),
    bytesServed: bigint("bytes_served", { mode: "number" }).notNull().default(0),
    estTokensSaved: bigint("est_tokens_saved", { mode: "number" }).notNull().default(0),
  },
  (table) => [
    unique("bot_rollups_15m_bucket_unique").on(
      table.orgId,
      table.siteId,
      table.bucketStart,
      table.botId,
      table.verificationTier,
      table.pathGroup,
      table.statusClass,
      table.robotsPolicyViolation,
      table.markdownServed,
    ),
    index("bot_rollups_15m_org_bucket_idx").on(table.orgId, table.siteId, table.bucketStart),
  ],
);

export const attributionSessions = pgTable(
  "attribution_sessions",
  {
    atgRef: text("atg_ref").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    aiEngine: text("ai_engine").notNull(),
    attributionType: attributionTypeEnum("attribution_type").notNull(),
    landingPath: text("landing_path").notNull(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("attribution_sessions_org_site_idx").on(table.orgId, table.siteId),
    index("attribution_sessions_expires_at_idx").on(table.expiresAt),
  ],
);

export const attributionRollups1h = pgTable(
  "attribution_rollups_1h",
  {
    id: serial("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    bucketStart: timestamp("bucket_start", { withTimezone: true }).notNull(),
    aiEngine: text("ai_engine").notNull(),
    observedVisits: integer("observed_visits").notNull().default(0),
    darkAiLowEst: integer("dark_ai_low_est").notNull().default(0),
    darkAiHighEst: integer("dark_ai_high_est").notNull().default(0),
    confidenceScore: doublePrecision("confidence_score").notNull().default(0),
  },
  (table) => [
    unique("attribution_rollups_1h_bucket_unique").on(
      table.orgId,
      table.siteId,
      table.bucketStart,
      table.aiEngine,
    ),
    index("attribution_rollups_1h_org_bucket_idx").on(table.orgId, table.siteId, table.bucketStart),
  ],
);

export const revenueConversions = pgTable(
  "revenue_conversions",
  {
    id: serial("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    provider: revenueProviderEnum("provider").notNull(),
    externalTxId: text("external_tx_id").notNull(),
    amountCents: integer("amount_cents").notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("USD"),
    atgRef: text("atg_ref").references(() => attributionSessions.atgRef, {
      onDelete: "set null",
    }),
    aiEngine: text("ai_engine"),
    attributionType: attributionTypeEnum("attribution_type"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("revenue_conversions_org_provider_tx_unique").on(
      table.orgId,
      table.provider,
      table.externalTxId,
    ),
    index("revenue_conversions_org_occurred_idx").on(table.orgId, table.siteId, table.occurredAt),
  ],
);

export const publicAudits = pgTable(
  "public_audits",
  {
    id: text("id").primaryKey(),
    normalizedUrl: text("normalized_url").notNull(),
    score: integer("score").notNull(),
    reportJson: jsonb("report_json").$type<AuditReport>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("public_audits_url_expires_idx").on(table.normalizedUrl, table.expiresAt)],
);

export const botPolicies = pgTable(
  "bot_policies",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    pathPattern: text("path_pattern").notNull(),
    botId: text("bot_id").notNull(),
    action: botPolicyActionEnum("action").notNull(),
    priority: integer("priority").notNull().default(100),
    enabled: boolean("enabled").notNull().default(true),
    rateLimitRpm: integer("rate_limit_rpm"),
    priceUsdcMicros: bigint("price_usdc_micros", { mode: "number" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("bot_policies_org_site_priority_idx").on(table.orgId, table.siteId, table.priority),
  ],
);

export const dodoUsageFlushBatches = pgTable("dodo_usage_flush_batches", {
  batchId: text("batch_id").primaryKey(),
  orgId: text("org_id").references(() => organizations.id, { onDelete: "set null" }),
  eventCount: integer("event_count").notNull(),
  status: flushBatchStatusEnum("status").notNull().default("pending"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  flushedAt: timestamp("flushed_at", { withTimezone: true }),
});

export const dodoWebhookEvents = pgTable("dodo_webhook_events", {
  eventId: text("event_id").primaryKey(),
  eventType: text("event_type").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const organizationMembers = pgTable(
  "organization_members",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: orgRoleEnum("role").notNull().default("owner"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("organization_members_org_user_idx").on(table.orgId, table.userId),
    index("organization_members_user_id_idx").on(table.userId),
  ],
);

export const schema = {
  planTierEnum,
  botCategoryEnum,
  botVerificationTierEnum,
  botPolicyActionEnum,
  attributionTypeEnum,
  revenueProviderEnum,
  flushBatchStatusEnum,
  orgRoleEnum,
  user,
  session,
  account,
  verification,
  organizations,
  organizationMembers,
  sites,
  botRollups15m,
  attributionSessions,
  attributionRollups1h,
  revenueConversions,
  publicAudits,
  botPolicies,
  dodoUsageFlushBatches,
  dodoWebhookEvents,
};
