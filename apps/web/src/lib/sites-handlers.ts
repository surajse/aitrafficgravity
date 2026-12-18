import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { generateSiteTokens, normalizeSiteDomain } from "@/lib/site-tokens";
import type { OrgContext } from "@/lib/tenant";
import { AuthError, requireOrgContext } from "@/lib/tenant";

export interface PublicSiteView {
  id: string;
  orgId: string;
  domain: string;
  publicToken: string;
  verificationToken: string;
  agentTwinEnabled: boolean;
  antiCloakingMinParity: number;
  createdAt: Date | string;
}

export interface SiteRepository {
  listByOrg(orgId: string): Promise<PublicSiteView[]>;
  getById(orgId: string, siteId: string): Promise<PublicSiteView | null>;
  create(input: {
    id: string;
    orgId: string;
    domain: string;
    publicToken: string;
    ingestSecretHash: string;
    verificationToken: string;
  }): Promise<PublicSiteView>;
  deleteById(orgId: string, siteId: string): Promise<boolean>;
}

export interface SitesHandlerDeps {
  resolveOrgContext?: (request: Request) => Promise<OrgContext>;
  createRepo?: (ctx: OrgContext) => SiteRepository;
}

const CreateSiteSchema = z.object({
  domain: z.string().trim().min(3, "Domain is required.").max(255),
});

function toPublicView(row: {
  id: string;
  orgId: string;
  domain: string;
  publicToken: string;
  verificationToken: string;
  agentTwinEnabled: boolean;
  antiCloakingMinParity: number;
  createdAt: Date;
}): PublicSiteView {
  return {
    id: row.id,
    orgId: row.orgId,
    domain: row.domain,
    publicToken: row.publicToken,
    verificationToken: row.verificationToken,
    agentTwinEnabled: row.agentTwinEnabled,
    antiCloakingMinParity: row.antiCloakingMinParity,
    createdAt: row.createdAt,
  };
}

function defaultRepoFromContext(ctx: OrgContext): SiteRepository {
  return {
    async listByOrg() {
      const rows = await ctx.scopedDb.listSites();
      return rows.map(toPublicView);
    },
    async getById(_orgId, siteId) {
      const rows = await ctx.scopedDb.getSiteById(siteId);
      const row = rows[0];
      return row ? toPublicView(row) : null;
    },
    async create(input) {
      const rows = await ctx.scopedDb.createSite({
        id: input.id,
        domain: input.domain,
        publicToken: input.publicToken,
        ingestSecretHash: input.ingestSecretHash,
        verificationToken: input.verificationToken,
      });
      const row = rows[0];
      if (!row) {
        throw new Error("Failed to insert site record.");
      }
      return toPublicView(row);
    },
    async deleteById(_orgId, siteId) {
      const rows = await ctx.scopedDb.deleteSiteById(siteId);
      return rows.length > 0;
    },
  };
}

function handleErrorResponse(error: unknown): NextResponse {
  if (error instanceof AuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  return NextResponse.json({ error: "Service unavailable or not configured." }, { status: 503 });
}

export function createSitesHandlers(deps: SitesHandlerDeps = {}) {
  const resolveCtx = deps.resolveOrgContext ?? ((req: Request) => requireOrgContext(req));
  const getRepo = deps.createRepo ?? defaultRepoFromContext;

  return {
    async listSites(request: Request): Promise<NextResponse> {
      try {
        const ctx = await resolveCtx(request);
        const sites = await getRepo(ctx).listByOrg(ctx.orgId);
        return NextResponse.json({ sites }, { status: 200 });
      } catch (error) {
        return handleErrorResponse(error);
      }
    },

    async createSite(request: Request): Promise<NextResponse> {
      let ctx: OrgContext;
      try {
        ctx = await resolveCtx(request);
      } catch (error) {
        return handleErrorResponse(error);
      }

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
      }

      const parsed = CreateSiteSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? "Invalid site payload." },
          { status: 400 },
        );
      }

      let domain: string;
      try {
        domain = normalizeSiteDomain(parsed.data.domain);
      } catch {
        return NextResponse.json({ error: "Invalid domain format." }, { status: 400 });
      }

      const tokens = generateSiteTokens();
      try {
        const site = await getRepo(ctx).create({
          id: `site_${randomUUID()}`,
          orgId: ctx.orgId,
          domain,
          publicToken: tokens.publicToken,
          ingestSecretHash: tokens.ingestSecretHash,
          verificationToken: tokens.verificationToken,
        });

        // Return plaintext ingest secret ONCE on creation; never stored in DB.
        return NextResponse.json(
          {
            site,
            ingest_secret_once: tokens.ingestSecretPlaintext,
          },
          { status: 201 },
        );
      } catch (error) {
        return handleErrorResponse(error);
      }
    },

    async getSite(request: Request, siteId: string): Promise<NextResponse> {
      try {
        const ctx = await resolveCtx(request);
        const site = await getRepo(ctx).getById(ctx.orgId, siteId);
        if (!site) {
          return NextResponse.json({ error: "Site not found." }, { status: 404 });
        }
        return NextResponse.json({ site }, { status: 200 });
      } catch (error) {
        return handleErrorResponse(error);
      }
    },

    async deleteSite(request: Request, siteId: string): Promise<NextResponse> {
      try {
        const ctx = await resolveCtx(request);
        const deleted = await getRepo(ctx).deleteById(ctx.orgId, siteId);
        if (!deleted) {
          return NextResponse.json({ error: "Site not found." }, { status: 404 });
        }
        return NextResponse.json({ deleted: true, id: siteId }, { status: 200 });
      } catch (error) {
        return handleErrorResponse(error);
      }
    },
  };
}
