import { NextResponse } from "next/server";
import { z } from "zod";

import type { PaidSelfServePlan } from "@/lib/dodo";
import { createDodoClient, getProductIdForPlan, loadDodoEnv } from "@/lib/dodo";
import type { OrgContext } from "@/lib/tenant";
import { AuthError, requireOrgContext } from "@/lib/tenant";

const CheckoutRequestSchema = z.object({
  plan: z.enum(["starter", "pro", "agency"]),
  returnUrl: z.url().optional(),
});

export interface BillingHandlerDeps {
  resolveOrgContext?: (request: Request) => Promise<OrgContext>;
  createCheckoutSession?: (input: {
    orgId: string;
    plan: PaidSelfServePlan;
    returnUrl: string;
  }) => Promise<{ sessionId: string; checkoutUrl: string }>;
  createPortalSession?: (input: {
    customerId: string;
    returnUrl: string;
  }) => Promise<{ link: string }>;
}

function defaultReturnUrl(): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/dashboard/billing`;
}

export function createBillingHandlers(deps: BillingHandlerDeps = {}) {
  const resolveCtx = deps.resolveOrgContext ?? ((req: Request) => requireOrgContext(req));

  return {
    async checkout(request: Request): Promise<NextResponse> {
      let ctx: OrgContext;
      try {
        ctx = await resolveCtx(request);
      } catch (error) {
        if (error instanceof AuthError) {
          return NextResponse.json({ error: error.message }, { status: error.status });
        }
        return NextResponse.json({ error: "Auth unavailable." }, { status: 503 });
      }

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
      }

      const parsed = CheckoutRequestSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? "Invalid checkout request." },
          { status: 400 },
        );
      }

      const returnUrl = parsed.data.returnUrl ?? defaultReturnUrl();

      try {
        if (deps.createCheckoutSession) {
          const result = await deps.createCheckoutSession({
            orgId: ctx.orgId,
            plan: parsed.data.plan,
            returnUrl,
          });
          return NextResponse.json(result, { status: 200 });
        }

        const env = loadDodoEnv();
        const client = createDodoClient(env);
        const session = await client.checkoutSessions.create({
          product_cart: [{ product_id: getProductIdForPlan(parsed.data.plan, env), quantity: 1 }],
          metadata: { org_id: ctx.orgId, plan_tier: parsed.data.plan },
          return_url: returnUrl,
        });

        if (!session.checkout_url) {
          return NextResponse.json(
            { error: "Dodo did not return a hosted checkout URL." },
            { status: 502 },
          );
        }

        return NextResponse.json(
          { sessionId: session.session_id, checkoutUrl: session.checkout_url },
          { status: 200 },
        );
      } catch {
        return NextResponse.json(
          { error: "Billing checkout is not configured on this environment." },
          { status: 503 },
        );
      }
    },

    async portal(request: Request): Promise<NextResponse> {
      let ctx: OrgContext;
      try {
        ctx = await resolveCtx(request);
      } catch (error) {
        if (error instanceof AuthError) {
          return NextResponse.json({ error: error.message }, { status: error.status });
        }
        return NextResponse.json({ error: "Auth unavailable." }, { status: 503 });
      }

      const orgRows = await ctx.scopedDb.getOrganization();
      const customerId = orgRows[0]?.dodoCustomerId;
      if (!customerId) {
        return NextResponse.json(
          { error: "No active Dodo Payments customer linked to this workspace." },
          { status: 400 },
        );
      }

      const returnUrl = defaultReturnUrl();

      try {
        if (deps.createPortalSession) {
          const result = await deps.createPortalSession({ customerId, returnUrl });
          return NextResponse.json(result, { status: 200 });
        }

        const client = createDodoClient();
        const session = await client.customers.customerPortal.create(customerId, {
          return_url: returnUrl,
        });
        return NextResponse.json({ link: session.link }, { status: 200 });
      } catch {
        return NextResponse.json({ error: "Customer portal is unavailable." }, { status: 503 });
      }
    },
  };
}
