import { toNextJsHandler } from "better-auth/next-js";

import { getAuth } from "@/lib/auth";

export async function GET(request: Request) {
  try {
    const handlers = toNextJsHandler(getAuth());
    return handlers.GET(request);
  } catch {
    return new Response(JSON.stringify({ error: "Auth service is not configured." }), {
      status: 503,
      headers: { "content-type": "application/json" },
    });
  }
}

export async function POST(request: Request) {
  try {
    const handlers = toNextJsHandler(getAuth());
    return handlers.POST(request);
  } catch {
    return new Response(JSON.stringify({ error: "Auth service is not configured." }), {
      status: 503,
      headers: { "content-type": "application/json" },
    });
  }
}
