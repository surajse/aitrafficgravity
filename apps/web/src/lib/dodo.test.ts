import type { PlanTier } from "@aitrafficgravity/shared";
import type { EventInput } from "dodopayments/resources/usage-events";
import { describe, expect, it, vi } from "vitest";

import type { DodoWebhookStore } from "@/lib/dodo-webhook-handler";
import { createDodoWebhookHandler } from "@/lib/dodo-webhook-handler";
import type { RawMeterEvent } from "@/lib/meter-flush";
import {
  aggregateRollupMeterRows,
  createCronFlushHandler,
  flushDodoMeters,
  HOSTINGER_CRON_COMMAND,
  prepareDodoMeterBatches,
} from "@/lib/meter-flush";

function createInMemoryWebhookStore() {
  const processed = new Set<string>();
  const updates: Array<{ orgId: string; planTier: PlanTier; includedEventsMonthly: number }> = [];

  const store: DodoWebhookStore = {
    async hasProcessed(eventId) {
      return processed.has(eventId);
    },
    async markProcessed(eventId) {
      processed.add(eventId);
    },
    async updateOrgSubscription(input) {
      updates.push({
        orgId: input.orgId,
        planTier: input.planTier,
        includedEventsMonthly: input.includedEventsMonthly,
      });
    },
  };

  return { store, processed, updates };
}

describe("Dodo Payments Standard Webhooks handler", () => {
  const webhookHeaders = {
    "webhook-id": "msg_test_01",
    "webhook-signature": "v1,fake_sig",
    "webhook-timestamp": "1766059200",
  };

  it("rejects missing headers and invalid HMAC signatures with 401", async () => {
    const { store, updates } = createInMemoryWebhookStore();
    const handler = createDodoWebhookHandler({
      store,
      unwrap: () => {
        throw new Error("Invalid signature");
      },
      resolvePlan: () => "pro",
    });

    const missing = await handler(
      new Request("http://localhost/api/webhooks/dodo", { method: "POST", body: "{}" }),
    );
    expect(missing.status).toBe(401);

    const invalid = await handler(
      new Request("http://localhost/api/webhooks/dodo", {
        method: "POST",
        headers: webhookHeaders,
        body: JSON.stringify({ type: "subscription.active" }),
      }),
    );
    expect(invalid.status).toBe(401);
    expect(updates).toHaveLength(0);
  });

  it("processes a valid webhook once and short-circuits duplicate event_id idempotently", async () => {
    const { store, updates } = createInMemoryWebhookStore();
    const handler = createDodoWebhookHandler({
      store,
      unwrap: () => ({
        type: "subscription.active",
        data: {
          subscription_id: "sub_123",
          product_id: "pdt_pro",
          customer: { customer_id: "cus_456" },
          metadata: { org_id: "org_alpha" },
        },
      }),
      resolvePlan: (productId) => (productId === "pdt_pro" ? "pro" : null),
    });

    const r1 = await handler(
      new Request("http://localhost/api/webhooks/dodo", {
        method: "POST",
        headers: webhookHeaders,
        body: "{}",
      }),
    );
    expect(r1.status).toBe(200);
    expect(await r1.json()).toEqual({
      received: true,
      duplicate: false,
      type: "subscription.active",
    });
    expect(updates).toEqual([
      { orgId: "org_alpha", planTier: "pro", includedEventsMonthly: 2_000_000 },
    ]);

    // Duplicate delivery with same webhook-id must NOT re-mutate org subscription
    const r2 = await handler(
      new Request("http://localhost/api/webhooks/dodo", {
        method: "POST",
        headers: webhookHeaders,
        body: "{}",
      }),
    );
    expect(r2.status).toBe(200);
    expect(await r2.json()).toEqual({ received: true, duplicate: true });
    expect(updates).toHaveLength(1);
  });
});

describe("Dodo /events/ingest meter flush & Hostinger cron guardrails", () => {
  it("chunks 2,350 events into 3 batches (1000, 1000, 350) with numeric values and deterministic IDs", async () => {
    const now = new Date("2026-12-18T12:00:00.000Z");
    const events: RawMeterEvent[] = Array.from({ length: 2350 }, (_, idx) => ({
      eventId: `edge_org1_site1_${idx}`,
      customerId: "cus_123",
      eventName: "ai.edge.events",
      value: 42,
      occurredAt: new Date(now.getTime() - 10 * 60 * 1000),
    }));

    const sentBatches: EventInput[][] = [];
    const result = await flushDodoMeters(events, {
      now,
      ingestFn: async (batch) => {
        sentBatches.push(batch);
        return { ingested_count: batch.length };
      },
    });

    expect(result.batchesSent).toBe(3);
    expect(result.batchSizes).toEqual([1000, 1000, 350]);
    expect(result.eventsAccepted).toBe(2350);
    expect(result.clampedCount).toBe(0);
    expect(sentBatches[0]?.[0]?.metadata?.value).toBe(42);
    expect(typeof sentBatches[0]?.[0]?.metadata?.value).toBe("number");
  });

  it("clamps stale timestamps (>50m old) to now - 60s with late_flush: true and rejects >5m future", () => {
    const now = new Date("2026-12-18T12:00:00.000Z");
    const staleDate = new Date(now.getTime() - 55 * 60 * 1000);
    const { batches, clampedCount } = prepareDodoMeterBatches(
      [
        {
          eventId: "stale_1",
          customerId: "cus_1",
          eventName: "ai.edge.events",
          value: 10,
          occurredAt: staleDate,
        },
        {
          // Duplicate event_id within batch must be dropped so Dodo doesn't reject entire request
          eventId: "stale_1",
          customerId: "cus_1",
          eventName: "ai.edge.events",
          value: 10,
          occurredAt: staleDate,
        },
      ],
      now,
    );

    expect(clampedCount).toBe(1);
    expect(batches[0]).toHaveLength(1);
    expect(batches[0]?.[0]?.timestamp).toBe(new Date(now.getTime() - 60_000).toISOString());
    expect(batches[0]?.[0]?.metadata?.late_flush).toBe(true);

    const futureDate = new Date(now.getTime() + 6 * 60 * 1000);
    expect(() =>
      prepareDodoMeterBatches(
        [
          {
            eventId: "future_1",
            customerId: "cus_1",
            eventName: "ai.edge.events",
            value: 5,
            occurredAt: futureDate,
          },
        ],
        now,
      ),
    ).toThrow(/5 minutes in the future/);
  });

  it("aggregates multiple bot/path rollup rows in the same 15m bucket without dropping counts", () => {
    const bucketStart = new Date("2026-12-18T12:00:00.000Z");
    const aggregated = aggregateRollupMeterRows([
      {
        orgId: "org_a",
        siteId: "site_1",
        bucketStart,
        requestCount: 15,
        dodoCustomerId: "cus_a",
      },
      {
        orgId: "org_a",
        siteId: "site_1",
        bucketStart,
        requestCount: 27,
        dodoCustomerId: "cus_a",
      },
      {
        orgId: "org_b",
        siteId: "site_2",
        bucketStart,
        requestCount: 9,
        dodoCustomerId: "cus_b",
      },
    ]);

    expect(aggregated).toHaveLength(2);
    expect(aggregated[0]).toMatchObject({
      eventId: `edge_org_a_site_1_${bucketStart.getTime()}`,
      customerId: "cus_a",
      value: 42,
    });
    expect(aggregated[1]).toMatchObject({
      eventId: `edge_org_b_site_2_${bucketStart.getTime()}`,
      customerId: "cus_b",
      value: 9,
    });
  });

  it("rejects missing or wrong CRON_SECRET with 401 and verifies Hostinger cron command invariants", async () => {
    const ingestFn = vi.fn(async (b: EventInput[]) => ({ ingested_count: b.length }));
    const handler = createCronFlushHandler({
      cronSecret: "super_secret_cron_key",
      loadPendingEvents: async () => [],
      ingestFn,
    });

    const missing = await handler(
      new Request("http://localhost/api/cron/flush-meters", { method: "POST" }),
    );
    expect(missing.status).toBe(401);

    const wrong = await handler(
      new Request("http://localhost/api/cron/flush-meters", {
        method: "POST",
        headers: { authorization: "Bearer wrong_key" },
      }),
    );
    expect(wrong.status).toBe(401);

    const ok = await handler(
      new Request("http://localhost/api/cron/flush-meters", {
        method: "POST",
        headers: { authorization: "Bearer super_secret_cron_key" },
      }),
    );
    expect(ok.status).toBe(200);

    // Hostinger Business cron command constraints: < 255 chars and ZERO '%' characters
    expect(HOSTINGER_CRON_COMMAND.length).toBeLessThan(255);
    expect(HOSTINGER_CRON_COMMAND).not.toContain("%");
  });
});
