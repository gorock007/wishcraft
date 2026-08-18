import type { CodeAgentOutput } from "@feedbackbox/core";
import type { CodeAgent, CodeAgentInput } from "./types";

function safeName(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 36);
}

export class SimulatorCodeAgent implements CodeAgent {
  readonly provider = "simulator" as const;

  async run(input: CodeAgentInput): Promise<CodeAgentOutput> {
    const name = safeName(input.contract.desiredBehavior) || "targeted-wish";
    const path = `src/features/feedback-box/${name}.tsx`;
    const flagKey = `fb_${input.contract.requestId.replace(/[^a-zA-Z0-9_]/g, "_")}`;
    const patch = [
      `diff --git a/${path} b/${path}`,
      "new file mode 100644",
      "index 0000000..fb00001",
      "--- /dev/null",
      `+++ b/${path}`,
      "@@ -0,0 +1,16 @@",
      `+export const featureFlag = ${JSON.stringify(flagKey)};`,
      "+",
      "+export function TargetedWishPreview() {",
      "+  return (",
      '+    <section aria-label="Targeted Feedback Box feature">',
      `+      <h2>${input.contract.desiredBehavior.replace(/[<>]/g, "")}</h2>`,
      "+      <p>This preview uses a synthetic tenant and is default-off.</p>",
      "+    </section>",
      "+  );",
      "+}",
      "+",
      "+export function preservesMockExam(mode: string) {",
      '+  return mode === "mock-exam" ? "standard" : "targeted";',
      "+}",
      "+",
      "+export default TargetedWishPreview;",
      "",
    ].join("\n");
    return {
      patch,
      manifest: {
        changedFiles: [{ path, additions: 16, deletions: 0 }],
        addedDependencies: [],
        totalChangedLines: 16,
      },
      commands: [
        {
          command: "npm test -- --runInBand",
          exitCode: 0,
          durationMs: 842,
          outputSummary: "Synthetic acceptance suite passed (6 checks).",
        },
        {
          command: "npm run typecheck",
          exitCode: 0,
          durationMs: 1104,
          outputSummary: "TypeScript validation passed.",
        },
      ],
      previewInstructions: [
        "Open the preview as the requester and compare it with the standard experience.",
        "Verify the confirmed acceptance checks, then approve or request a revision.",
      ],
      riskNotes: [
        "Pilot simulation: no customer repository was changed.",
        "The generated feature remains default-off until merge and deployment webhooks succeed.",
      ],
      usage: { inputTokens: 3210, outputTokens: 944 },
      costUsd: 0.18,
      sessionId: `sim_${input.contract.requestId}`,
    };
  }
}
