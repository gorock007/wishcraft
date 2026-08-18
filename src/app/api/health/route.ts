import { sql } from "drizzle-orm";
import { getDb, hasDatabase } from "@/db";
import { environmentStatus } from "@/lib/environment";
import { isRuntimeHealthy, type DatabaseStatus } from "@/lib/health";
import { logEvent, requestCorrelationId } from "@/lib/logging";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const correlationId = requestCorrelationId(request);
  const configuration = environmentStatus();
  let database: DatabaseStatus = "not_configured";
  if (hasDatabase()) {
    try {
      await getDb().execute(sql`select 1`);
      database = "ready";
    } catch {
      database = "unavailable";
    }
  }
  const healthy = isRuntimeHealthy(configuration, database);
  logEvent(healthy ? "info" : "error", "runtime.health_checked", {
    correlationId,
    mode: configuration.mode,
    database,
    healthy,
  });
  return Response.json(
    {
      status: healthy ? "healthy" : "unhealthy",
      mode: configuration.mode,
      checks: {
        configuration: configuration.valid ? "ready" : "invalid",
        database,
      },
      commitSha: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12),
      checkedAt: new Date().toISOString(),
    },
    {
      status: healthy ? 200 : 503,
      headers: {
        "Cache-Control": "no-store",
        "X-Request-Id": correlationId,
      },
    },
  );
}
