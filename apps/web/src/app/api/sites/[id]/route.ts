import { createSitesHandlers } from "@/lib/sites-handlers";

const handlers = createSitesHandlers();

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handlers.getSite(request, id);
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handlers.deleteSite(request, id);
}
