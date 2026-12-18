import { neon } from "@neondatabase/serverless";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import { drizzle } from "drizzle-orm/neon-http";

import { loadDatabaseEnv } from "./env";
import { schema } from "./schema";

export type AppDatabase = NeonHttpDatabase<typeof schema>;

export function createDbClient(databaseUrl?: string): AppDatabase {
  const resolvedUrl = databaseUrl ?? loadDatabaseEnv().DATABASE_URL;
  const sql = neon(resolvedUrl);
  return drizzle({ client: sql, schema });
}
