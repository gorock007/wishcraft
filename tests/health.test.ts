import { describe, expect, it } from "vitest";
import { isRuntimeHealthy } from "@/lib/health";

describe("runtime health", () => {
  it("allows an explicitly database-free demo", () => {
    expect(
      isRuntimeHealthy({ mode: "demo", valid: true }, "not_configured"),
    ).toBe(true);
  });

  it("requires a configured database to be reachable, including in demo mode", () => {
    expect(
      isRuntimeHealthy({ mode: "demo", valid: true }, "unavailable"),
    ).toBe(false);
    expect(isRuntimeHealthy({ mode: "demo", valid: true }, "ready")).toBe(
      true,
    );
  });

  it("requires both valid configuration and a ready database in connected mode", () => {
    expect(
      isRuntimeHealthy({ mode: "connected", valid: true }, "not_configured"),
    ).toBe(false);
    expect(
      isRuntimeHealthy({ mode: "connected", valid: false }, "ready"),
    ).toBe(false);
  });
});
