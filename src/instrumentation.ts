export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const [{ assertEnvironmentReady }, { logEvent }] = await Promise.all([
    import("@/lib/environment"),
    import("@/lib/logging"),
  ]);
  try {
    const status = assertEnvironmentReady();
    logEvent("info", "runtime.configuration_ready", {
      mode: status.mode,
      warnings: status.warnings.length,
      deploymentId: process.env.VERCEL_DEPLOYMENT_ID,
      commitSha: process.env.VERCEL_GIT_COMMIT_SHA,
    });
    for (const warning of status.warnings) {
      logEvent("warn", "runtime.configuration_warning", { warning });
    }
  } catch (error) {
    logEvent("error", "runtime.configuration_failed", {
      message: error instanceof Error ? error.message : "Unknown error",
    });
    throw error;
  }
}
