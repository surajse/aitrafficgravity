import { randomUUID } from "node:crypto";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { z } from "zod";

import { createDbClient, organizationMembers, organizations, schema } from "@/db";

const AuthEnvSchema = z.object({
  BETTER_AUTH_SECRET: z.string().min(16, "BETTER_AUTH_SECRET must be at least 16 characters long."),
  BETTER_AUTH_URL: z.url("BETTER_AUTH_URL must be a valid URL."),
  GITHUB_CLIENT_ID: z.string().min(1).optional(),
  GITHUB_CLIENT_SECRET: z.string().min(1).optional(),
});

function createSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const suffix = randomUUID().slice(0, 8);
  return `${base || "workspace"}-${suffix}`;
}

export function createAuthInstance() {
  const parsed = AuthEnvSchema.safeParse({
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    GITHUB_CLIENT_ID: process.env.GITHUB_CLIENT_ID || undefined,
    GITHUB_CLIENT_SECRET: process.env.GITHUB_CLIENT_SECRET || undefined,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".") || "env"}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid Better Auth configuration: ${details}`);
  }

  const db = createDbClient();
  const hasGithub = Boolean(parsed.data.GITHUB_CLIENT_ID && parsed.data.GITHUB_CLIENT_SECRET);

  return betterAuth({
    secret: parsed.data.BETTER_AUTH_SECRET,
    baseURL: parsed.data.BETTER_AUTH_URL,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema,
    }),
    emailAndPassword: {
      enabled: true,
    },
    ...(hasGithub && parsed.data.GITHUB_CLIENT_ID && parsed.data.GITHUB_CLIENT_SECRET
      ? {
          socialProviders: {
            github: {
              clientId: parsed.data.GITHUB_CLIENT_ID,
              clientSecret: parsed.data.GITHUB_CLIENT_SECRET,
            },
          },
        }
      : {}),
    databaseHooks: {
      user: {
        create: {
          after: async (createdUser) => {
            const orgId = `org_${randomUUID()}`;
            const workspaceName = createdUser.name
              ? `${createdUser.name}'s Workspace`
              : "Default Workspace";

            await db.insert(organizations).values({
              id: orgId,
              name: workspaceName,
              slug: createSlug(workspaceName),
              planTier: "community",
            });

            await db.insert(organizationMembers).values({
              id: `mem_${randomUUID()}`,
              orgId,
              userId: createdUser.id,
              role: "owner",
            });
          },
        },
      },
    },
  });
}

let cachedAuth: ReturnType<typeof createAuthInstance> | null = null;

export function getAuth() {
  if (!cachedAuth) {
    cachedAuth = createAuthInstance();
  }
  return cachedAuth;
}
