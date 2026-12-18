import { createHash } from "node:crypto";

import { auditUrl, SsrfError, sanitizeAuditUrl } from "@aitrafficgravity/auditor-core";
import type { AuditReport } from "@aitrafficgravity/shared";
import { and, desc, eq, gt } from "drizzle-orm";

import { createDbClient, publicAudits } from "@/db";

export const AUDIT_CACHE_TTL_MS = 10 * 60 * 1000;

export class AuditUpstreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuditUpstreamError";
  }
}

export interface StoredAuditRecord {
  id: string;
  normalizedUrl: string;
  report: AuditReport;
  expiresAt: Date;
}

export interface AuditCacheStore {
  getValidCached(normalizedUrl: string, now: Date): Promise<StoredAuditRecord | null>;
  getById(id: string): Promise<StoredAuditRecord | null>;
  save(record: StoredAuditRecord): Promise<void>;
}

export interface AuditServiceResult {
  id: string;
  cached: boolean;
  report: AuditReport;
}

export interface AuditServiceDeps {
  store?: AuditCacheStore;
  auditFn?: (normalizedUrl: string) => Promise<AuditReport>;
  now?: () => Date;
}

export function deriveAuditCacheId(normalizedUrl: string): string {
  const digest = createHash("sha256").update(normalizedUrl).digest("hex").slice(0, 16);
  return `aud_${digest}`;
}

export function createNeonAuditCacheStore(): AuditCacheStore {
  const db = createDbClient();

  return {
    async getValidCached(normalizedUrl: string, now: Date) {
      const rows = await db
        .select()
        .from(publicAudits)
        .where(and(eq(publicAudits.normalizedUrl, normalizedUrl), gt(publicAudits.expiresAt, now)))
        .orderBy(desc(publicAudits.createdAt))
        .limit(1);
      const row = rows[0];
      if (!row) {
        return null;
      }
      return {
        id: row.id,
        normalizedUrl: row.normalizedUrl,
        report: row.reportJson,
        expiresAt: row.expiresAt,
      };
    },

    async getById(id: string) {
      const rows = await db.select().from(publicAudits).where(eq(publicAudits.id, id)).limit(1);
      const row = rows[0];
      if (!row) {
        return null;
      }
      return {
        id: row.id,
        normalizedUrl: row.normalizedUrl,
        report: row.reportJson,
        expiresAt: row.expiresAt,
      };
    },

    async save(record: StoredAuditRecord) {
      await db
        .insert(publicAudits)
        .values({
          id: record.id,
          normalizedUrl: record.normalizedUrl,
          score: record.report.score,
          reportJson: record.report,
          expiresAt: record.expiresAt,
        })
        .onConflictDoUpdate({
          target: publicAudits.id,
          set: {
            score: record.report.score,
            reportJson: record.report,
            createdAt: new Date(),
            expiresAt: record.expiresAt,
          },
        });
    },
  };
}

function ensureHttpScheme(raw: string): string {
  const trimmed = raw.trim();
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export async function runOrGetCachedAudit(
  rawUrl: string,
  deps: AuditServiceDeps = {},
): Promise<AuditServiceResult> {
  const normalizedUrl = sanitizeAuditUrl(ensureHttpScheme(rawUrl)).toString();
  const now = deps.now?.() ?? new Date();
  const store = deps.store ?? createNeonAuditCacheStore();

  const cached = await store.getValidCached(normalizedUrl, now);
  if (cached) {
    return {
      id: cached.id,
      cached: true,
      report: cached.report,
    };
  }

  let report: AuditReport;
  try {
    const auditor = deps.auditFn ?? auditUrl;
    report = await auditor(normalizedUrl);
  } catch (error) {
    if (error instanceof SsrfError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : "Target site could not be reached.";
    throw new AuditUpstreamError(message);
  }

  const id = deriveAuditCacheId(normalizedUrl);
  const reportWithId: AuditReport = { ...report, id };
  await store.save({
    id,
    normalizedUrl,
    report: reportWithId,
    expiresAt: new Date(now.getTime() + AUDIT_CACHE_TTL_MS),
  });

  return {
    id,
    cached: false,
    report: reportWithId,
  };
}

export async function getAuditById(
  id: string,
  store?: AuditCacheStore,
): Promise<StoredAuditRecord | null> {
  const resolvedStore = store ?? createNeonAuditCacheStore();
  return resolvedStore.getById(id);
}
