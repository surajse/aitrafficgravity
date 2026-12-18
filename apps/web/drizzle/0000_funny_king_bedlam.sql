CREATE TYPE "public"."attribution_type" AS ENUM('observed_explicit', 'probabilistic_dark_ai');--> statement-breakpoint
CREATE TYPE "public"."bot_category" AS ENUM('training_crawler', 'search_rag_indexer', 'user_action_fetcher', 'undeclared_scraper');--> statement-breakpoint
CREATE TYPE "public"."bot_policy_action" AS ENUM('allow_free', 'serve_markdown', 'throttle', 'block', 'require_x402');--> statement-breakpoint
CREATE TYPE "public"."bot_verification_tier" AS ENUM('verified_crypto', 'verified_ip', 'self_declared_unverified');--> statement-breakpoint
CREATE TYPE "public"."flush_batch_status" AS ENUM('pending', 'flushed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."org_role" AS ENUM('owner', 'admin', 'member');--> statement-breakpoint
CREATE TYPE "public"."plan_tier" AS ENUM('community', 'starter', 'pro', 'agency', 'enterprise');--> statement-breakpoint
CREATE TYPE "public"."revenue_provider" AS ENUM('stripe', 'shopify', 'dodo');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attribution_rollups_1h" (
	"id" serial PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"site_id" text NOT NULL,
	"bucket_start" timestamp with time zone NOT NULL,
	"ai_engine" text NOT NULL,
	"observed_visits" integer DEFAULT 0 NOT NULL,
	"dark_ai_low_est" integer DEFAULT 0 NOT NULL,
	"dark_ai_high_est" integer DEFAULT 0 NOT NULL,
	"confidence_score" double precision DEFAULT 0 NOT NULL,
	CONSTRAINT "attribution_rollups_1h_bucket_unique" UNIQUE("org_id","site_id","bucket_start","ai_engine")
);
--> statement-breakpoint
CREATE TABLE "attribution_sessions" (
	"atg_ref" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"site_id" text NOT NULL,
	"ai_engine" text NOT NULL,
	"attribution_type" "attribution_type" NOT NULL,
	"landing_path" text NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bot_policies" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"site_id" text NOT NULL,
	"path_pattern" text NOT NULL,
	"bot_id" text NOT NULL,
	"action" "bot_policy_action" NOT NULL,
	"priority" integer DEFAULT 100 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"rate_limit_rpm" integer,
	"price_usdc_micros" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bot_rollups_15m" (
	"id" serial PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"site_id" text NOT NULL,
	"bucket_start" timestamp with time zone NOT NULL,
	"bot_id" text NOT NULL,
	"bot_category" "bot_category" NOT NULL,
	"verification_tier" "bot_verification_tier" NOT NULL,
	"path_group" text NOT NULL,
	"status_class" varchar(8) NOT NULL,
	"robots_policy_violation" boolean DEFAULT false NOT NULL,
	"markdown_served" boolean DEFAULT false NOT NULL,
	"request_count" integer DEFAULT 0 NOT NULL,
	"bytes_served" bigint DEFAULT 0 NOT NULL,
	"est_tokens_saved" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "bot_rollups_15m_bucket_unique" UNIQUE("org_id","site_id","bucket_start","bot_id","verification_tier","path_group","status_class","robots_policy_violation","markdown_served")
);
--> statement-breakpoint
CREATE TABLE "dodo_usage_flush_batches" (
	"batch_id" text PRIMARY KEY NOT NULL,
	"org_id" text,
	"event_count" integer NOT NULL,
	"status" "flush_batch_status" DEFAULT 'pending' NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"flushed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "dodo_webhook_events" (
	"event_id" text PRIMARY KEY NOT NULL,
	"event_type" text NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organization_members" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" "org_role" DEFAULT 'owner' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"plan_tier" "plan_tier" DEFAULT 'community' NOT NULL,
	"dodo_customer_id" text,
	"dodo_subscription_id" text,
	"included_events_monthly" integer DEFAULT 50000 NOT NULL,
	"event_spend_cap_multiplier" double precision DEFAULT 1.5 NOT NULL,
	"citation_credits_balance" integer DEFAULT 0 NOT NULL,
	"white_label_domain" text,
	"ee_license_key_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_slug_unique" UNIQUE("slug"),
	CONSTRAINT "organizations_white_label_domain_unique" UNIQUE("white_label_domain")
);
--> statement-breakpoint
CREATE TABLE "public_audits" (
	"id" text PRIMARY KEY NOT NULL,
	"normalized_url" text NOT NULL,
	"score" integer NOT NULL,
	"report_json" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "revenue_conversions" (
	"id" serial PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"site_id" text NOT NULL,
	"provider" "revenue_provider" NOT NULL,
	"external_tx_id" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"currency" varchar(3) DEFAULT 'USD' NOT NULL,
	"atg_ref" text,
	"ai_engine" text,
	"attribution_type" "attribution_type",
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "revenue_conversions_org_provider_tx_unique" UNIQUE("org_id","provider","external_tx_id")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "sites" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"domain" text NOT NULL,
	"public_token" text NOT NULL,
	"ingest_secret_hash" text NOT NULL,
	"verification_token" text NOT NULL,
	"agent_twin_enabled" boolean DEFAULT false NOT NULL,
	"anti_cloaking_min_parity" double precision DEFAULT 0.98 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attribution_rollups_1h" ADD CONSTRAINT "attribution_rollups_1h_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attribution_rollups_1h" ADD CONSTRAINT "attribution_rollups_1h_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attribution_sessions" ADD CONSTRAINT "attribution_sessions_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attribution_sessions" ADD CONSTRAINT "attribution_sessions_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bot_policies" ADD CONSTRAINT "bot_policies_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bot_policies" ADD CONSTRAINT "bot_policies_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bot_rollups_15m" ADD CONSTRAINT "bot_rollups_15m_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bot_rollups_15m" ADD CONSTRAINT "bot_rollups_15m_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dodo_usage_flush_batches" ADD CONSTRAINT "dodo_usage_flush_batches_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revenue_conversions" ADD CONSTRAINT "revenue_conversions_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revenue_conversions" ADD CONSTRAINT "revenue_conversions_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revenue_conversions" ADD CONSTRAINT "revenue_conversions_atg_ref_attribution_sessions_atg_ref_fk" FOREIGN KEY ("atg_ref") REFERENCES "public"."attribution_sessions"("atg_ref") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "attribution_rollups_1h_org_bucket_idx" ON "attribution_rollups_1h" USING btree ("org_id","site_id","bucket_start");--> statement-breakpoint
CREATE INDEX "attribution_sessions_org_site_idx" ON "attribution_sessions" USING btree ("org_id","site_id");--> statement-breakpoint
CREATE INDEX "attribution_sessions_expires_at_idx" ON "attribution_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "bot_policies_org_site_priority_idx" ON "bot_policies" USING btree ("org_id","site_id","priority");--> statement-breakpoint
CREATE INDEX "bot_rollups_15m_org_bucket_idx" ON "bot_rollups_15m" USING btree ("org_id","site_id","bucket_start");--> statement-breakpoint
CREATE UNIQUE INDEX "organization_members_org_user_idx" ON "organization_members" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE INDEX "organization_members_user_id_idx" ON "organization_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "public_audits_url_expires_idx" ON "public_audits" USING btree ("normalized_url","expires_at");--> statement-breakpoint
CREATE INDEX "revenue_conversions_org_occurred_idx" ON "revenue_conversions" USING btree ("org_id","site_id","occurred_at");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sites_public_token_idx" ON "sites" USING btree ("public_token");--> statement-breakpoint
CREATE UNIQUE INDEX "sites_org_domain_idx" ON "sites" USING btree ("org_id","domain");--> statement-breakpoint
CREATE INDEX "sites_org_id_idx" ON "sites" USING btree ("org_id");