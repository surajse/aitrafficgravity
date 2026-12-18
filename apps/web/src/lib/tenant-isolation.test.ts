import { describe, expect, it } from "vitest";

import { createDbClient, scopedByOrg } from "@/db";
import { hashIngestSecret } from "@/lib/site-tokens";
import type { PublicSiteView, SiteRepository } from "@/lib/sites-handlers";
import { createSitesHandlers } from "@/lib/sites-handlers";
import type {
  aggregateTelemetrySummary,
  RollupRowView,
  TelemetryRepository,
} from "@/lib/telemetry-handlers";
import { createTelemetryHandler } from "@/lib/telemetry-handlers";
import type { OrgContext } from "@/lib/tenant";
import { requireOrgContext } from "@/lib/tenant";

const TEST_DB_URL = "postgresql://test:test@ep-test.neon.tech/neondb?sslmode=require";

interface StoredSite extends PublicSiteView {
  ingestSecretHash: string;
}

function makeOrgContext(orgId: string, userId: string): OrgContext {
  const db = createDbClient(TEST_DB_URL);
  return {
    orgId,
    userId,
    role: "owner",
    scopedDb: scopedByOrg(db, orgId),
  };
}

function createMemorySiteRepo(store: Map<string, StoredSite>): SiteRepository {
  const toPublic = (s: StoredSite): PublicSiteView => ({
    id: s.id,
    orgId: s.orgId,
    domain: s.domain,
    publicToken: s.publicToken,
    verificationToken: s.verificationToken,
    agentTwinEnabled: s.agentTwinEnabled,
    antiCloakingMinParity: s.antiCloakingMinParity,
    createdAt: s.createdAt,
  });

  return {
    async listByOrg(orgId) {
      return [...store.values()].filter((s) => s.orgId === orgId).map(toPublic);
    },
    async getById(orgId, siteId) {
      const s = store.get(siteId);
      return s && s.orgId === orgId ? toPublic(s) : null;
    },
    async create(input) {
      const record: StoredSite = {
        ...input,
        agentTwinEnabled: false,
        antiCloakingMinParity: 0.98,
        createdAt: new Date("2026-12-18T12:00:00Z"),
      };
      store.set(record.id, record);
      return toPublic(record);
    },
    async deleteById(orgId, siteId) {
      const s = store.get(siteId);
      if (!s || s.orgId !== orgId) {
        return false;
      }
      store.delete(siteId);
      return true;
    },
  };
}

describe("requireOrgContext fail-closed auth", () => {
  it("throws 401 when unauthenticated and 403 when user has no org membership", async () => {
    const db = createDbClient(TEST_DB_URL);

    await expect(
      requireOrgContext(new Request("http://localhost/api/sites"), {
        getSessionUserId: async () => null,
        getDb: () => db,
      }),
    ).rejects.toMatchObject({ status: 401 });

    await expect(
      requireOrgContext(new Request("http://localhost/api/sites"), {
        getSessionUserId: async () => "user_orphan",
        getMembership: async () => null,
        getDb: () => db,
      }),
    ).rejects.toMatchObject({ status: 403 });
  });
});

describe("cross-tenant IDOR protection & one-time ingest secrets", () => {
  it("hashes atg_ing_* secrets at rest, returns plaintext once, and blocks Org B from reading/deleting Org A sites", async () => {
    const store = new Map<string, StoredSite>();
    const repo = createMemorySiteRepo(store);

    const orgAHandlers = createSitesHandlers({
      resolveOrgContext: async () => makeOrgContext("org_alpha", "user_a"),
      createRepo: () => repo,
    });
    const orgBHandlers = createSitesHandlers({
      resolveOrgContext: async () => makeOrgContext("org_beta", "user_b"),
      createRepo: () => repo,
    });

    // Org A creates a site
    const createRes = await orgAHandlers.createSite(
      new Request("http://localhost/api/sites", {
        method: "POST",
        body: JSON.stringify({ domain: "https://www.alpha-saas.com/docs" }),
      }),
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      site: PublicSiteView;
      ingest_secret_once: string;
    };

    expect(createdJson.site.domain).toBe("alpha-saas.com");
    expect(createdJson.ingest_secret_once.startsWith("atg_ing_")).toBe(true);
    expect("ingestSecretHash" in createdJson.site).toBe(false);

    // Stored record contains ONLY SHA-256 hash, never plaintext secret
    const stored = store.get(createdJson.site.id);
    expect(stored?.ingestSecretHash).toBe(hashIngestSecret(createdJson.ingest_secret_once));
    expect(stored?.ingestSecretHash).not.toBe(createdJson.ingest_secret_once);

    // Org A list does NOT leak secret or hash
    const listARes = await orgAHandlers.listSites(new Request("http://localhost/api/sites"));
    const listAText = await listARes.text();
    expect(listAText).toContain("alpha-saas.com");
    expect(listAText).not.toContain(createdJson.ingest_secret_once);
    expect(listAText).not.toContain(stored?.ingestSecretHash ?? "NOPE");

    // Org B IDOR attempts MUST all fail cleanly
    const listBRes = await orgBHandlers.listSites(new Request("http://localhost/api/sites"));
    const listBJson = (await listBRes.json()) as { sites: PublicSiteView[] };
    expect(listBJson.sites).toHaveLength(0);

    const getBRes = await orgBHandlers.getSite(
      new Request(`http://localhost/api/sites/${createdJson.site.id}`),
      createdJson.site.id,
    );
    expect(getBRes.status).toBe(404);

    const delBRes = await orgBHandlers.deleteSite(
      new Request(`http://localhost/api/sites/${createdJson.site.id}`, { method: "DELETE" }),
      createdJson.site.id,
    );
    expect(delBRes.status).toBe(404);
    expect(store.has(createdJson.site.id)).toBe(true);

    // Org A can delete its own site
    const delARes = await orgAHandlers.deleteSite(
      new Request(`http://localhost/api/sites/${createdJson.site.id}`, { method: "DELETE" }),
      createdJson.site.id,
    );
    expect(delARes.status).toBe(200);
    expect(store.has(createdJson.site.id)).toBe(false);
  });

  it("blocks Org B from querying Org A telemetry and aggregates real bot rollups accurately", async () => {
    const rollups: RollupRowView[] = [
      {
        bucketStart: "2026-12-18T12:00:00Z",
        botId: "gptbot",
        botCategory: "training_crawler",
        verificationTier: "verified_crypto",
        pathGroup: "/docs/*",
        statusClass: "2xx",
        robotsPolicyViolation: false,
        markdownServed: true,
        requestCount: 10,
        bytesServed: 4000,
        estTokensSaved: 1500,
      },
      {
        bucketStart: "2026-12-18T12:15:00Z",
        botId: "claudebot",
        botCategory: "training_crawler",
        verificationTier: "verified_ip",
        pathGroup: "/pricing",
        statusClass: "2xx",
        robotsPolicyViolation: true,
        markdownServed: false,
        requestCount: 4,
        bytesServed: 2000,
        estTokensSaved: 0,
      },
      {
        bucketStart: "2026-12-18T12:15:00Z",
        botId: "perplexitybot",
        botCategory: "search_rag_indexer",
        verificationTier: "self_declared_unverified",
        pathGroup: "/docs/*",
        statusClass: "2xx",
        robotsPolicyViolation: false,
        markdownServed: false,
        requestCount: 6,
        bytesServed: 3000,
        estTokensSaved: 0,
      },
    ];

    const telemetryRepo: TelemetryRepository = {
      async siteBelongsToOrg(orgId, siteId) {
        return orgId === "org_alpha" && siteId === "site_a";
      },
      async listRollups() {
        return rollups;
      },
    };

    const orgBTelemetry = createTelemetryHandler({
      resolveOrgContext: async () => makeOrgContext("org_beta", "user_b"),
      createRepo: () => telemetryRepo,
    });
    const denied = await orgBTelemetry(
      new Request("http://localhost/api/telemetry?siteId=site_a&range=24h"),
    );
    expect(denied.status).toBe(404);

    const orgATelemetry = createTelemetryHandler({
      resolveOrgContext: async () => makeOrgContext("org_alpha", "user_a"),
      createRepo: () => telemetryRepo,
    });
    const allowed = await orgATelemetry(
      new Request("http://localhost/api/telemetry?siteId=site_a&range=24h"),
    );
    expect(allowed.status).toBe(200);
    const summary = (await allowed.json()) as ReturnType<typeof aggregateTelemetrySummary>;

    expect(summary.totalRequests).toBe(20);
    expect(summary.verifiedRequests).toBe(14);
    expect(summary.verifiedCryptoRequests).toBe(10);
    expect(summary.verifiedIpRequests).toBe(4);
    expect(summary.unverifiedRequests).toBe(6);
    expect(summary.robotsViolations).toBe(4);
    expect(summary.markdownServedCount).toBe(10);
    expect(summary.estTokensSaved).toBe(1500);
    expect(summary.categoryBreakdown.training_crawler).toBe(14);
    expect(summary.categoryBreakdown.search_rag_indexer).toBe(6);
    expect(summary.topPathGroups[0]).toEqual({ pathGroup: "/docs/*", requests: 16 });
  });
});
