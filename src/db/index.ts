import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

function createDatabase() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required when persistent mode is enabled");
  }
  return drizzle(neon(databaseUrl), { schema });
}

let database: ReturnType<typeof createDatabase> | null = null;

export function getDb(): ReturnType<typeof createDatabase> {
  database ??= createDatabase();
  return database;
}

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}
