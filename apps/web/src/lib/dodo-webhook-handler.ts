import type { PlanTier } from "@aitrafficgravity/shared";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

import { createDbClient, dodoWebhookEvents, organizations } from "@/db";
import {
  createDodoClient,
  getIncludedEventsForPlan,
  loadDodoEnv,
  resolvePlanByProductId,
} from "@/lib/dodo";

export interface VerifiedDodoWebhookPayload {
  type: string;
  data?: {
    subscription_id?: string;
    product_id?: string;
    customer?: {
      customer_id?: string;
    };
    metadata?: Record<string, string | undefined>;
  };
}

export interface DodoWebhookStore {
  hasProcessed(eventId: string): Promise<boolean>;
  markProcessed(eventId: string, eventType: string): Promise<void>;
  updateOrgSubscription(input: {
    orgId: string;
    planTier: PlanTier;
    dodoCustomerId?: string;
    dodoSubscriptionId?: string;
    includedEventsMonthly: number;
  }): Promise<void>;
}

export interface DodoWebhookHandlerDeps {
  unwrap?: (rawBody: string, headers: Record<string, string>) => VerifiedDodoWebhookPayload;
  store?: DodoWebhookStore;
  resolvePlan?: (productId: string | undefined) => PlanTier | null;
}

function createNeonWebhookStore(): DodoWebhookStore {
  const db = createDbClient();
  return {
    async hasProcessed(eventId: string) {
      const rows = await db
        .select({ eventId: dodoWebhookEvents.eventId })
        .from(dodoWebhookEvents)
        .where(eq(dodoWebhookEvents.eventId, eventId))
        .limit(1);
      return rows.length > 0;
    },
    async markProcessed(eventId: string, eventType: string) {
      await db
        .insert(dodoWebhookEvents)
        .values({ eventId, eventType })
        .onConflictDoNothing({ target: dodoWebhookEvents.eventId });
    },
    async updateOrgSubscription(input) {
      await db
        .update(organizations)
        .set({
          planTier: input.planTier,
          includedEventsMonthly: input.includedEventsMonthly,
          ...(input.dodoCustomerId ? { dodoCustomerId: input.dodoCustomerId } : {}),
          ...(input.dodoSubscriptionId ? { dodoSubscriptionId: input.dodoSubscriptionId } : {}),
          updatedAt: new Date(),
        })
        .where(eq(organizations.id, input.orgId));
    },
  };
}

const ACTIVE_EVENTS = new Set([
  "subscription.active",
  "subscription.renewed",
  "subscription.plan_changed",
]);
const DOWNGRADE_EVENTS = new Set([
  "subscription.cancelled",
  "subscription.expired",
  "subscription.failed",
]);

function collectWebhookHeaders(request: Request): Record<string, string> {
  const result: Record<string, string> = {};
  for (const name of ["webhook-id", "webhook-signature", "webhook-timestamp"]) {
    const val = request.headers.get(name);
    if (val) {
      result[name] = val;
    }
  }
  return result;
}

/**
 * Standard Webhooks HMAC-SHA256 verified Dodo Payments webhook handler.
 * NEVER uses IP allowlists. Enforces idempotency via `dodo_webhook_events`.
 */
export function createDodoWebhookHandler(deps: DodoWebhookHandlerDeps = {}) {
  return async function handleDodoWebhook(request: Request): Promise<NextResponse> {
    const rawBody = await request.text();
    const headers = collectWebhookHeaders(request);
    const webhookId = headers["webhook-id"];

    if (!webhookId || !headers["webhook-signature"] || !headers["webhook-timestamp"]) {
      return NextResponse.json(
        { error: "Missing required Standard Webhooks signature headers." },
        { status: 401 },
      );
    }

    let unwrapFn = deps.unwrap;
    let resolvePlanFn = deps.resolvePlan;
    if (!unwrapFn || !resolvePlanFn) {
      try {
        const env = loadDodoEnv();
        const client = createDodoClient(env);
        unwrapFn =
          unwrapFn ??
          ((body, hdrs) =>
            client.webhooks.unwrap(body, {
              headers: hdrs,
            }) as unknown as VerifiedDodoWebhookPayload);
        resolvePlanFn = resolvePlanFn ?? ((productId) => resolvePlanByProductId(productId, env));
      } catch {
        return NextResponse.json({ error: "Dodo Payments is not configured." }, { status: 503 });
      }
    }

    let event: VerifiedDodoWebhookPayload;
    try {
      event = unwrapFn(rawBody, headers);
    } catch {
      return NextResponse.json({ error: "Invalid webhook HMAC signature." }, { status: 401 });
    }

    const store = deps.store ?? createNeonWebhookStore();
    if (await store.hasProcessed(webhookId)) {
      return NextResponse.json({ received: true, duplicate: true }, { status: 200 });
    }

    const orgId = event.data?.metadata?.org_id;
    if (orgId) {
      if (ACTIVE_EVENTS.has(event.type)) {
        const planTier = resolvePlanFn(event.data?.product_id);
        if (planTier) {
          await store.updateOrgSubscription({
            orgId,
            planTier,
            dodoCustomerId: event.data?.customer?.customer_id,
            dodoSubscriptionId: event.data?.subscription_id,
            includedEventsMonthly: getIncludedEventsForPlan(planTier),
          });
        }
      } else if (DOWNGRADE_EVENTS.has(event.type)) {
        await store.updateOrgSubscription({
          orgId,
          planTier: "community",
          dodoCustomerId: event.data?.customer?.customer_id,
          dodoSubscriptionId: event.data?.subscription_id,
          includedEventsMonthly: getIncludedEventsForPlan("community"),
        });
      }
    }

    await store.markProcessed(webhookId, event.type);
    return NextResponse.json(
      { received: true, duplicate: false, type: event.type },
      { status: 200 },
    );
  };
}
