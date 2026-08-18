const CONNECTED_REQUIRED = [
  "DATABASE_URL",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "BLOB_READ_WRITE_TOKEN",
  "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
  "CLERK_SECRET_KEY",
  "CLERK_NAATIACE_ORGANIZATION_ID",
  "HOST_IDENTITY_SECRET",
  "FEEDBACKBOX_HOST_PROJECT_KEY",
  "FEEDBACKBOX_APP_URL",
  "FLAGS",
  "FLAGS_SECRET",
  "FEEDBACKBOX_AGENT_BROKER_URL",
  "FEEDBACKBOX_AGENT_BROKER_KEY",
  "FEEDBACKBOX_AGENT_WORKSPACE",
  "FEEDBACKBOX_REPOSITORY_ARCHIVE_URL",
  "FEEDBACKBOX_REPOSITORY_DIRECTORY",
  "GITHUB_APP_ID",
  "GITHUB_APP_PRIVATE_KEY",
  "GITHUB_INSTALLATION_ID",
  "GITHUB_REPOSITORY",
  "GITHUB_WEBHOOK_SECRET",
  "VERCEL_PROJECT_ID",
  "VERCEL_TOKEN",
  "VERCEL_WEBHOOK_SECRET",
  "HOST_NOTIFICATION_SECRET",
  "CRON_SECRET",
] as const;

const CLERK_REQUIRED = [
  "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
  "CLERK_SECRET_KEY",
  "CLERK_NAATIACE_ORGANIZATION_ID",
] as const;

export interface EnvironmentStatus {
  mode: "demo" | "connected";
  valid: boolean;
  errors: string[];
  warnings: string[];
}

function configured(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

export function environmentStatus(): EnvironmentStatus {
  const errors: string[] = [];
  const warnings: string[] = [];
  const serverSetting = process.env.FEEDBACKBOX_DEMO_MODE;
  const publicSetting = process.env.NEXT_PUBLIC_FEEDBACKBOX_DEMO_MODE;
  const demo = serverSetting !== "false";

  if (serverSetting && !["true", "false"].includes(serverSetting)) {
    errors.push("FEEDBACKBOX_DEMO_MODE must be true or false.");
  }
  if (publicSetting && !["true", "false"].includes(publicSetting)) {
    errors.push("NEXT_PUBLIC_FEEDBACKBOX_DEMO_MODE must be true or false.");
  }
  if (
    serverSetting !== undefined &&
    publicSetting !== undefined &&
    serverSetting !== publicSetting
  ) {
    errors.push("Public and server demo-mode settings must match.");
  }

  const configuredClerk = CLERK_REQUIRED.filter(configured);
  if (
    configuredClerk.length > 0 &&
    configuredClerk.length < CLERK_REQUIRED.length
  ) {
    const missingClerk = CLERK_REQUIRED.filter((name) => !configured(name));
    errors.push(
      `Clerk authentication is partially configured; missing: ${missingClerk.join(", ")}.`,
    );
  }

  if (demo) {
    if (serverSetting === undefined || publicSetting === undefined) {
      warnings.push("Demo mode is using its local-safe default.");
    }
  } else {
    const missing: string[] = CONNECTED_REQUIRED.filter(
      (name) => !configured(name),
    );
    if (!configured("AI_GATEWAY_API_KEY") && !configured("VERCEL_OIDC_TOKEN")) {
      missing.push("AI_GATEWAY_API_KEY or VERCEL_OIDC_TOKEN");
    }
    if (missing.length > 0) {
      errors.push(`Connected mode is missing: ${missing.join(", ")}.`);
    }
    const hostSecret = process.env.HOST_IDENTITY_SECRET ?? "";
    if (
      hostSecret.length < 32 ||
      hostSecret === "replace-with-at-least-32-random-bytes"
    ) {
      errors.push(
        "HOST_IDENTITY_SECRET must contain at least 32 random bytes.",
      );
    }
    if (
      process.env.CRON_SECRET === "replace-with-a-random-retention-cron-secret"
    ) {
      errors.push("CRON_SECRET must not use the example value.");
    }
    if (process.env.FEEDBACKBOX_AGENT_WORKSPACE === process.cwd()) {
      errors.push(
        "FEEDBACKBOX_AGENT_WORKSPACE cannot be the control-plane checkout.",
      );
    }
  }

  return {
    mode: demo ? "demo" : "connected",
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function assertEnvironmentReady(): EnvironmentStatus {
  const status = environmentStatus();
  if (!status.valid) throw new Error(status.errors.join(" "));
  return status;
}
