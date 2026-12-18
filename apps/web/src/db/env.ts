import { z } from "zod";

export const DatabaseEnvSchema = z.object({
  DATABASE_URL: z
    .url("DATABASE_URL must be a valid URL.")
    .refine(
      (url) => url.startsWith("postgres://") || url.startsWith("postgresql://"),
      "DATABASE_URL must use postgres:// or postgresql:// protocol.",
    ),
});

export type DatabaseEnv = z.infer<typeof DatabaseEnvSchema>;

/**
 * Validates database environment variables loudly at startup. Never falls back
 * to silent default credentials or empty strings.
 */
export function parseDatabaseEnv(raw: Record<string, string | undefined>): DatabaseEnv {
  const parsed = DatabaseEnvSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid database environment configuration: ${details}`);
  }
  return parsed.data;
}

export function loadDatabaseEnv(): DatabaseEnv {
  return parseDatabaseEnv(process.env);
}
