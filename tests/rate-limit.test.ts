import { describe, expect, it } from "vitest";
import { checkWishLimit } from "@/lib/rate-limit";

describe("pilot budgets", () => {
  it("allows at most three wishes per host user per day", async () => {
    const identity = {
      organizationId: "org_naatiace",
      projectId: "project_naatiace",
      userId: `rate_${crypto.randomUUID()}`,
      traits: {},
      nonce: "rate-test",
    };
    const results = [];
    for (let index = 0; index < 4; index += 1) {
      results.push(await checkWishLimit(identity));
    }
    expect(results.map((result) => result.allowed)).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(results[2]?.remaining).toBe(0);
  });
});
