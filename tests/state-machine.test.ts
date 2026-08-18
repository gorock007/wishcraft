import { describe, expect, it } from "vitest";
import {
  canTransition,
  InvalidRequestTransitionError,
  assertTransition,
} from "@feedbackbox/core";

describe("request state machine", () => {
  it("supports the low-risk happy path", () => {
    const path = [
      "clarifying",
      "contract_ready",
      "user_confirmed",
      "building",
      "validating",
      "preview_ready",
      "user_approved",
      "team_review",
      "merged",
      "enabled",
      "verified",
      "closed",
    ] as const;
    for (let index = 0; index < path.length - 1; index += 1) {
      expect(canTransition(path[index]!, path[index + 1]!)).toBe(true);
    }
  });

  it("supports generation authorization before a medium-risk build", () => {
    expect(canTransition("contract_ready", "team_review")).toBe(true);
    expect(canTransition("team_review", "building")).toBe(true);
  });

  it("does not permit a preview to become enabled without review and merge", () => {
    expect(() => assertTransition("preview_ready", "enabled")).toThrow(
      InvalidRequestTransitionError,
    );
  });
});
