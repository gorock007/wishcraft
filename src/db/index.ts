import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

function createDatabase() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required when persistent mode is enabled");
  }
  const client = postgres(databaseUrl, {
    // Supabase's transaction pooler does not support prepared statements.
    prepare: false,
    // Each Vercel function instance should hold at most one pooled connection.
    max: 1,
    idle_timeout: 20,
    connect_timeout: 10,
  });
  return drizzle(client, { schema });
}

let database: ReturnType<typeof createDatabase> | null = null;

export function getDb(): ReturnType<typeof createDatabase> {
  database ??= createDatabase();
  return database;
}

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}
