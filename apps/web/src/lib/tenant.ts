import { asc, eq } from "drizzle-orm";

import type { AppDatabase } from "@/db";
import { createDbClient, organizationMembers, scopedByOrg } from "@/db";
import { getAuth } from "@/lib/auth";

export class AuthError extends Error {
  readonly status: 401 | 403;
  constructor(message: string, status: 401 | 403) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

export interface OrgContext {
  userId: string;
  orgId: string;
  role: "owner" | "admin" | "member";
  scopedDb: ReturnType<typeof scopedByOrg>;
}

export interface TenantContextResolverDeps {
  getSessionUserId?: (request: Request) => Promise<string | null>;
  getMembership?: (userId: string) => Promise<{ orgId: string; role: OrgContext["role"] } | null>;
  getDb?: () => AppDatabase;
}

/**
 * Resolves the authenticated user's active organization context and returns a
 * strictly tenant-scoped Drizzle helper. Fails closed with 401/403.
 */
export async function requireOrgContext(
  request: Request,
  deps: TenantContextResolverDeps = {},
): Promise<OrgContext> {
  const getSessionUserId =
    deps.getSessionUserId ??
    (async (req: Request) => {
      const auth = getAuth();
      const sessionData = await auth.api.getSession({ headers: req.headers });
      return sessionData?.user?.id ?? null;
    });

  const userId = await getSessionUserId(request);
  if (!userId) {
    throw new AuthError("Authentication required.", 401);
  }

  const db = deps.getDb?.() ?? createDbClient();
  const getMembership =
    deps.getMembership ??
    (async (uid: string) => {
      const rows = await db
        .select({
          orgId: organizationMembers.orgId,
          role: organizationMembers.role,
        })
        .from(organizationMembers)
        .where(eq(organizationMembers.userId, uid))
        .orderBy(asc(organizationMembers.createdAt))
        .limit(1);
      return rows[0] ?? null;
    });

  const membership = await getMembership(userId);
  if (!membership) {
    throw new AuthError("No organization membership found for this account.", 403);
  }

  return {
    userId,
    orgId: membership.orgId,
    role: membership.role,
    scopedDb: scopedByOrg(db, membership.orgId),
  };
}
