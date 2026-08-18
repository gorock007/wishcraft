import { sql } from "drizzle-orm";
import { getDb, hasDatabase } from "@/db";
import { environmentStatus } from "@/lib/environment";
import { logEvent, requestCorrelationId } from "@/lib/logging";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const correlationId = requestCorrelationId(request);
  const configuration = environmentStatus();
  let database: "ready" | "not_configured" | "unavailable" = "not_configured";
  if (hasDatabase()) {
    try {
      await getDb().execute(sql`select 1`);
      database = "ready";
    } catch {
      database = "unavailable";
    }
  }
  const healthy =
    configuration.valid &&
    (configuration.mode === "demo" || database === "ready");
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
