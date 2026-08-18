import type { EnvironmentStatus } from "./environment";

export type DatabaseStatus = "ready" | "not_configured" | "unavailable";

export function isRuntimeHealthy(
  configuration: Pick<EnvironmentStatus, "mode" | "valid">,
  database: DatabaseStatus,
): boolean {
  if (!configuration.valid) return false;
  if (database === "not_configured") return configuration.mode === "demo";
  return database === "ready";
}
