import { OrgQuotaRecordSchema } from "./types.js";

export type QuotaCheckResult =
  | { allowed: true; used: number; cap: number | null }
  | { allowed: false; used: number; cap: number };

/**
 * Checks per-org monthly event spend cap synced to Cloudflare KV (`org_quota:<orgId>`).
 * Sheds excess traffic at the edge BEFORE burning D1/R2 writes.
 * If the quota key has not yet been provisioned in KV, returns allowed with cap: null.
 */
export async function checkOrgQuota(
  kv: KVNamespace,
  orgId: string,
  incomingEventCount: number,
): Promise<QuotaCheckResult> {
  const raw = await kv.get(`org_quota:${orgId}`);
  if (!raw) {
    return { allowed: true, used: 0, cap: null };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return { allowed: true, used: 0, cap: null };
  }

  const parsed = OrgQuotaRecordSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return { allowed: true, used: 0, cap: null };
  }

  const { used, cap } = parsed.data;
  if (used + incomingEventCount > cap) {
    return { allowed: false, used, cap };
  }

  return { allowed: true, used, cap };
}
