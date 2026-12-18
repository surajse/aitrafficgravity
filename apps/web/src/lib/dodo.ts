import type { PlanTier } from "@aitrafficgravity/shared";
import { PLAN_LIMITS } from "@aitrafficgravity/shared";
import DodoPayments from "dodopayments";
import { z } from "zod";

export const DodoEnvSchema = z.object({
  DODO_PAYMENTS_API_KEY: z.string().min(1, "DODO_PAYMENTS_API_KEY is required."),
  DODO_PAYMENTS_WEBHOOK_KEY: z.string().min(1, "DODO_PAYMENTS_WEBHOOK_KEY is required."),
  DODO_PAYMENTS_ENVIRONMENT: z.enum(["test_mode", "live_mode"]).default("test_mode"),
  DODO_STARTER_PRODUCT_ID: z.string().min(1, "DODO_STARTER_PRODUCT_ID is required."),
  DODO_PRO_PRODUCT_ID: z.string().min(1, "DODO_PRO_PRODUCT_ID is required."),
  DODO_AGENCY_PRODUCT_ID: z.string().min(1, "DODO_AGENCY_PRODUCT_ID is required."),
});

export type DodoEnv = z.infer<typeof DodoEnvSchema>;

export function loadDodoEnv(raw: Record<string, string | undefined> = process.env): DodoEnv {
  const parsed = DodoEnvSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".") || "env"}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid Dodo Payments configuration: ${details}`);
  }
  return parsed.data;
}

export function createDodoClient(env: DodoEnv = loadDodoEnv()): DodoPayments {
  return new DodoPayments({
    bearerToken: env.DODO_PAYMENTS_API_KEY,
    webhookKey: env.DODO_PAYMENTS_WEBHOOK_KEY,
    environment: env.DODO_PAYMENTS_ENVIRONMENT,
  });
}

export type PaidSelfServePlan = "starter" | "pro" | "agency";

export function getProductIdForPlan(plan: PaidSelfServePlan, env: DodoEnv): string {
  switch (plan) {
    case "starter":
      return env.DODO_STARTER_PRODUCT_ID;
    case "pro":
      return env.DODO_PRO_PRODUCT_ID;
    case "agency":
      return env.DODO_AGENCY_PRODUCT_ID;
  }
}

export function resolvePlanByProductId(
  productId: string | undefined,
  env: Pick<DodoEnv, "DODO_STARTER_PRODUCT_ID" | "DODO_PRO_PRODUCT_ID" | "DODO_AGENCY_PRODUCT_ID">,
): PlanTier | null {
  if (!productId) {
    return null;
  }
  if (productId === env.DODO_STARTER_PRODUCT_ID) return "starter";
  if (productId === env.DODO_PRO_PRODUCT_ID) return "pro";
  if (productId === env.DODO_AGENCY_PRODUCT_ID) return "agency";
  return null;
}

export function getIncludedEventsForPlan(tier: PlanTier): number {
  return PLAN_LIMITS[tier].included_events_monthly ?? 50_000_000;
}
