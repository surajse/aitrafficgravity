import { createSitesHandlers } from "@/lib/sites-handlers";

const handlers = createSitesHandlers();

export async function GET(request: Request) {
  return handlers.listSites(request);
}

export async function POST(request: Request) {
  return handlers.createSite(request);
}
