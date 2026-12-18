import type { SQL } from "drizzle-orm";
import { and, asc, desc, eq, gte } from "drizzle-orm";

import type { AppDatabase } from "./client";
import {
  attributionRollups1h,
  attributionSessions,
  botPolicies,
  botRollups15m,
  organizations,
  revenueConversions,
  sites,
} from "./schema";

export class TenantScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TenantScopeError";
  }
}

export function assertValidOrgId(orgId: string): string {
  const normalized = orgId.trim();
  if (normalized.length === 0) {
    throw new TenantScopeError("orgId must be a non-empty string for tenant-scoped queries.");
  }
  return normalized;
}

export type NewSiteInput = Omit<typeof sites.$inferInsert, "orgId">;
export type NewBotPolicyInput = Omit<typeof botPolicies.$inferInsert, "orgId">;

export function buildTenantFilter<TTable extends { orgId: typeof sites.orgId }>(
  table: TTable,
  orgId: string,
): SQL {
  const validOrgId = assertValidOrgId(orgId);
  return eq(table.orgId, validOrgId);
}

/**
 * Mandatory tenant-scoped data access wrapper. Structurally attaches
 * `eq(table.orgId, validOrgId)` to every read, insert, and delete so
 * cross-tenant IDOR bugs cannot occur by omission.
 */
export function scopedByOrg(db: AppDatabase, rawOrgId: string) {
  const orgId = assertValidOrgId(rawOrgId);

  return {
    orgId,

    whereOrg<TTable extends { orgId: typeof sites.orgId }>(table: TTable): SQL {
      return eq(table.orgId, orgId);
    },

    getOrganization() {
      return db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
    },

    listSites() {
      return db.select().from(sites).where(eq(sites.orgId, orgId)).orderBy(asc(sites.createdAt));
    },

    getSiteById(siteId: string) {
      return db
        .select()
        .from(sites)
        .where(and(eq(sites.orgId, orgId), eq(sites.id, siteId)))
        .limit(1);
    },

    createSite(values: NewSiteInput) {
      // Force orgId from the authenticated scope regardless of caller input.
      return db
        .insert(sites)
        .values({ ...values, orgId })
        .returning();
    },

    deleteSiteById(siteId: string) {
      return db
        .delete(sites)
        .where(and(eq(sites.orgId, orgId), eq(sites.id, siteId)))
        .returning();
    },

    listBotRollups(siteId: string, since: Date) {
      return db
        .select()
        .from(botRollups15m)
        .where(
          and(
            eq(botRollups15m.orgId, orgId),
            eq(botRollups15m.siteId, siteId),
            gte(botRollups15m.bucketStart, since),
          ),
        )
        .orderBy(desc(botRollups15m.bucketStart));
    },

    listAttributionSessions(siteId: string) {
      return db
        .select()
        .from(attributionSessions)
        .where(and(eq(attributionSessions.orgId, orgId), eq(attributionSessions.siteId, siteId)))
        .orderBy(desc(attributionSessions.firstSeenAt));
    },

    listAttributionRollups(siteId: string, since: Date) {
      return db
        .select()
        .from(attributionRollups1h)
        .where(
          and(
            eq(attributionRollups1h.orgId, orgId),
            eq(attributionRollups1h.siteId, siteId),
            gte(attributionRollups1h.bucketStart, since),
          ),
        )
        .orderBy(desc(attributionRollups1h.bucketStart));
    },

    listRevenueConversions(siteId: string) {
      return db
        .select()
        .from(revenueConversions)
        .where(and(eq(revenueConversions.orgId, orgId), eq(revenueConversions.siteId, siteId)))
        .orderBy(desc(revenueConversions.occurredAt));
    },

    listBotPolicies(siteId: string) {
      return db
        .select()
        .from(botPolicies)
        .where(and(eq(botPolicies.orgId, orgId), eq(botPolicies.siteId, siteId)))
        .orderBy(asc(botPolicies.priority));
    },

    createBotPolicy(values: NewBotPolicyInput) {
      return db
        .insert(botPolicies)
        .values({ ...values, orgId })
        .returning();
    },

    deleteBotPolicyById(policyId: string) {
      return db
        .delete(botPolicies)
        .where(and(eq(botPolicies.orgId, orgId), eq(botPolicies.id, policyId)))
        .returning();
    },
  };
}
