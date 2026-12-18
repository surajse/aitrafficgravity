import { createBillingHandlers } from "@/lib/billing-handlers";

const handlers = createBillingHandlers();

export async function POST(request: Request) {
  return handlers.portal(request);
}
