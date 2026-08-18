import { describe, expect, it } from "vitest";
import { contractsConflict, targetScopesEqual } from "@feedbackbox/core";
import { findReusableFeature, semanticSimilarity } from "@/lib/clustering";
import { createSeedState } from "@/lib/store/seed";

describe("feature reuse and conflicts", () => {
  it("maps a similar wish to one reusable feature", () => {
    const seed = createSeedState();
    const source = seed.contracts.find(
      (contract) => contract.id === "contract_vocab_v2",
    )!;
    const match = findReusableFeature(
      {
        ...source,
        problem: "I cannot filter vocabulary results for weak topics.",
        desiredBehavior:
          "Add vocabulary result filters for topic and incorrect answers.",
      },
      seed.features,
    );
    expect(match?.id).toBe("feat_vocabulary_filters");
    expect(
      semanticSimilarity(
        "vocabulary topic filters",
        "topic vocabulary filters",
      ),
    ).toBe(1);
  });

  it("detects incompatible behavior on the same feature surface", () => {
    const seed = createSeedState();
    const source = seed.contracts.find(
      (contract) => contract.id === "contract_audio_v1",
    )!;
    expect(
      contractsConflict(
        { ...source, desiredBehavior: "Show playback controls in study mode" },
        {
          ...source,
          id: "other",
          desiredBehavior: "Hide playback controls in study mode",
        },
      ),
    ).toBe(true);
  });

  it("compares target scopes without relying on object serialization order", () => {
    expect(
      targetScopesEqual(
        { kind: "user", userId: "learner_ava" },
        { userId: "learner_ava", kind: "user" },
      ),
    ).toBe(true);
    expect(
      targetScopesEqual(
        { kind: "workspace", workspaceId: "sydney" },
        { kind: "workspace", workspaceId: "melbourne" },
      ),
    ).toBe(false);
  });
});
