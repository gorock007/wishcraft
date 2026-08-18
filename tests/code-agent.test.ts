import { describe, expect, it } from "vitest";
import { SimulatorCodeAgent } from "@/lib/code-agents/simulator";
import { loadPolicyManifest } from "@/lib/policy-manifest";
import { createSeedState } from "@/lib/store/seed";

describe("normalized code-agent contract", () => {
  it("returns patch, manifest, evidence, risk notes, usage, and cost", async () => {
    const seed = createSeedState();
    const contract = seed.contracts.find(
      (item) => item.id === "contract_audio_v1",
    )!;
    const context = seed.contexts.find(
      (item) => item.id === "ctx_study_audio",
    )!;
    const policy = await loadPolicyManifest();
    const output = await new SimulatorCodeAgent().run({
      contract,
      context,
      repository: { baseCommit: "demo", workspacePath: process.cwd() },
      policy,
      fixture: policy.preview_fixture,
      budgetUsd: 10,
    });
    expect(output.patch).toContain("diff --git");
    expect(output.manifest.changedFiles).toHaveLength(1);
    expect(output.manifest.addedDependencies).toEqual([]);
    expect(output.commands.every((command) => command.exitCode === 0)).toBe(
      true,
    );
    expect(output.riskNotes.join(" ")).toContain("default-off");
    expect(output.usage.inputTokens).toBeGreaterThan(0);
    expect(output.costUsd).toBeGreaterThanOrEqual(0);
  });
});
