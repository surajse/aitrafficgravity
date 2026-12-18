import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import {
  account,
  attributionRollups1h,
  attributionSessions,
  botPolicies,
  botRollups15m,
  buildTenantFilter,
  createDbClient,
  dodoUsageFlushBatches,
  dodoWebhookEvents,
  organizationMembers,
  organizations,
  parseDatabaseEnv,
  publicAudits,
  revenueConversions,
  scopedByOrg,
  session,
  sites,
  TenantScopeError,
  user,
  verification,
} from "./index.js";

const TEST_DB_URL = "postgresql://test:test@ep-test.neon.tech/neondb?sslmode=require";

describe("parseDatabaseEnv", () => {
  it("accepts valid postgres:// and postgresql:// URLs", () => {
    expect(parseDatabaseEnv({ DATABASE_URL: TEST_DB_URL }).DATABASE_URL).toBe(TEST_DB_URL);
    expect(parseDatabaseEnv({ DATABASE_URL: "postgres://user:pass@localhost:5432/atg" })).toEqual({
      DATABASE_URL: "postgres://user:pass@localhost:5432/atg",
    });
  });

  it("fails loudly when DATABASE_URL is missing, invalid, or wrong protocol", () => {
    expect(() => parseDatabaseEnv({})).toThrow(/Invalid database environment configuration/);
    expect(() => parseDatabaseEnv({ DATABASE_URL: "" })).toThrow(
      /Invalid database environment configuration/,
    );
    expect(() => parseDatabaseEnv({ DATABASE_URL: "https://example.com" })).toThrow(
      /postgres:\/\/ or postgresql:\/\//,
    );
    expect(() => parseDatabaseEnv({ DATABASE_URL: "not-a-url" })).toThrow(/valid URL/);
  });
});

describe("Drizzle Postgres schema contracts", () => {
  it("defines all 10 required TRD tables plus Better Auth & org membership tables inside apps/web/src/db", () => {
    const names = [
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
      user,
      session,
      account,
      verification,
    ].map((t) => getTableConfig(t).name);

    expect(names).toEqual([
      "organizations",
      "organization_members",
      "sites",
      "bot_rollups_15m",
      "attribution_sessions",
      "attribution_rollups_1h",
      "revenue_conversions",
      "public_audits",
      "bot_policies",
      "dodo_usage_flush_batches",
      "dodo_webhook_events",
      "user",
      "session",
      "account",
      "verification",
    ]);
  });

  it("enforces critical unique constraints and primary keys for idempotency", () => {
    const revenueConfig = getTableConfig(revenueConversions);
    const revenueUniqueCols = revenueConfig.uniqueConstraints.map((u) =>
      u.columns.map((c) => c.name),
    );
    expect(revenueUniqueCols).toContainEqual(["org_id", "provider", "external_tx_id"]);

    const rollupConfig = getTableConfig(botRollups15m);
    const rollupUniqueCols = rollupConfig.uniqueConstraints.map((u) =>
      u.columns.map((c) => c.name),
    );
    expect(rollupUniqueCols).toContainEqual([
      "org_id",
      "site_id",
      "bucket_start",
      "bot_id",
      "verification_tier",
      "path_group",
      "status_class",
      "robots_policy_violation",
      "markdown_served",
    ]);

    const attrConfig = getTableConfig(attributionSessions);
    const atgRefCol = attrConfig.columns.find((c) => c.name === "atg_ref");
    expect(atgRefCol?.primary).toBe(true);

    const sitesConfig = getTableConfig(sites);
    const siteUniqueIdxNames = sitesConfig.indexes
      .filter((idx) => idx.config.unique)
      .map((idx) => idx.config.name);
    expect(siteUniqueIdxNames).toContain("sites_public_token_idx");
    expect(siteUniqueIdxNames).toContain("sites_org_domain_idx");

    const webhookConfig = getTableConfig(dodoWebhookEvents);
    const eventIdCol = webhookConfig.columns.find((c) => c.name === "event_id");
    expect(eventIdCol?.primary).toBe(true);
  });
});

describe("scopedByOrg tenant isolation", () => {
  it("rejects empty or whitespace-only orgId", () => {
    const db = createDbClient(TEST_DB_URL);
    expect(() => scopedByOrg(db, "")).toThrow(TenantScopeError);
    expect(() => scopedByOrg(db, "   ")).toThrow(TenantScopeError);
    expect(() => buildTenantFilter(sites, "")).toThrow(TenantScopeError);
  });

  it("compiles strictly tenant-scoped SQL predicates for reads and deletes", () => {
    const db = createDbClient(TEST_DB_URL);
    const orgA = scopedByOrg(db, "org_alpha");
    const orgB = scopedByOrg(db, "org_beta");

    const dialect = new PgDialect();
    const filterA = dialect.sqlToQuery(buildTenantFilter(sites, "org_alpha"));
    expect(filterA.sql).toContain('"org_id" = $1');
    expect(filterA.params).toEqual(["org_alpha"]);

    const getSiteSql = orgA.getSiteById("site_target").toSQL();
    expect(getSiteSql.sql).toContain('"sites"."org_id" = $1');
    expect(getSiteSql.sql).toContain('"sites"."id" = $2');
    expect(getSiteSql.sql).toContain("limit $3");
    expect(getSiteSql.params).toEqual(["org_alpha", "site_target", 1]);

    const deleteSiteSql = orgB.deleteSiteById("site_target").toSQL();
    expect(deleteSiteSql.sql).toContain('"sites"."org_id" = $1');
    expect(deleteSiteSql.params).toEqual(["org_beta", "site_target"]);

    const rollupsSql = orgA.listBotRollups("site_1", new Date("2026-12-18T00:00:00Z")).toSQL();
    expect(rollupsSql.sql).toContain('"bot_rollups_15m"."org_id" = $1');
    expect(rollupsSql.params[0]).toBe("org_alpha");

    const revenueSql = orgA.listRevenueConversions("site_1").toSQL();
    expect(revenueSql.sql).toContain('"revenue_conversions"."org_id" = $1');
    expect(revenueSql.params).toEqual(["org_alpha", "site_1"]);

    const policySql = orgA.deleteBotPolicyById("pol_1").toSQL();
    expect(policySql.sql).toContain('"bot_policies"."org_id" = $1');
    expect(policySql.params).toEqual(["org_alpha", "pol_1"]);
  });

  it("forces orgId from the authenticated scope on createSite", () => {
    const db = createDbClient(TEST_DB_URL);
    const orgA = scopedByOrg(db, "org_alpha");

    // Simulate an adversarial payload attempting to overwrite orgId.
    const maliciousPayload = {
      id: "site_new",
      domain: "example.com",
      publicToken: "atg_pub_123",
      ingestSecretHash: "sha256_abc",
      verificationToken: "verify_xyz",
      orgId: "org_victim",
    };

    const insertSql = orgA.createSite(maliciousPayload).toSQL();
    expect(insertSql.params).toContain("org_alpha");
    expect(insertSql.params).not.toContain("org_victim");
  });
});
