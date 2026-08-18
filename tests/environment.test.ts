import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { environmentStatus } from "@/lib/environment";

const keys = [
  "FEEDBACKBOX_DEMO_MODE",
  "NEXT_PUBLIC_FEEDBACKBOX_DEMO_MODE",
  "DATABASE_URL",
  "HOST_IDENTITY_SECRET",
  "CRON_SECRET",
] as const;

const original = new Map(keys.map((key) => [key, process.env[key]]));

beforeEach(() => {
  for (const key of keys) delete process.env[key];
});

afterEach(() => {
  for (const key of keys) {
    const value = original.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("release environment", () => {
  it("defaults to a valid local demo with an explicit warning", () => {
    expect(environmentStatus()).toMatchObject({
      mode: "demo",
      valid: true,
      warnings: ["Demo mode is using its local-safe default."],
    });
  });

  it("rejects mismatched public and server demo settings", () => {
    process.env.FEEDBACKBOX_DEMO_MODE = "true";
    process.env.NEXT_PUBLIC_FEEDBACKBOX_DEMO_MODE = "false";
    const status = environmentStatus();
    expect(status.valid).toBe(false);
    expect(status.errors.join(" ")).toContain("must match");
  });

  it("fails closed when connected mode is missing credentials", () => {
    process.env.FEEDBACKBOX_DEMO_MODE = "false";
    process.env.NEXT_PUBLIC_FEEDBACKBOX_DEMO_MODE = "false";
    process.env.HOST_IDENTITY_SECRET = "replace-with-at-least-32-random-bytes";
    process.env.CRON_SECRET = "replace-with-a-random-retention-cron-secret";
    const status = environmentStatus();
    expect(status).toMatchObject({ mode: "connected", valid: false });
    expect(status.errors.join(" ")).toContain("Connected mode is missing");
    expect(status.errors.join(" ")).toContain("HOST_IDENTITY_SECRET");
    expect(status.errors.join(" ")).toContain("CRON_SECRET");
  });
});
