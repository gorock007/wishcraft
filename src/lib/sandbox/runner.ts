import "server-only";
import { Sandbox, type NetworkPolicy } from "@vercel/sandbox";
import type { CodeAgentOutput, CommandEvidence } from "@feedbackbox/core";
import { evaluatePatch } from "@feedbackbox/core";
import type { FeedbackBoxPolicyManifest } from "@/lib/policy-manifest";

export interface SandboxValidationInput {
  archiveUrl: string;
  directoryName: string;
  patch: CodeAgentOutput;
  policy: FeedbackBoxPolicyManifest;
}

export interface SandboxValidationResult {
  commands: CommandEvidence[];
  sandboxId: string;
}

function summary(stdout: string, stderr: string): string {
  const combined = `${stdout}\n${stderr}`
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(
      /(?:token|secret|password|api[_-]?key)\s*[:=]\s*\S+/gi,
      "$1=[redacted]",
    )
    .trim();
  return combined.length > 1_200 ? `${combined.slice(0, 1_197)}…` : combined;
}

function initialNetworkPolicy(): NetworkPolicy {
  return {
    allow: ["registry.npmjs.org"],
    subnets: {
      deny: [
        "0.0.0.0/8",
        "10.0.0.0/8",
        "100.64.0.0/10",
        "127.0.0.0/8",
        "169.254.0.0/16",
        "172.16.0.0/12",
        "192.168.0.0/16",
        "224.0.0.0/4",
      ],
    },
  };
}

export class SandboxValidationError extends Error {
  constructor(
    message: string,
    readonly evidence: CommandEvidence[],
  ) {
    super(message);
    this.name = "SandboxValidationError";
  }
}

export async function validateInSandbox(
  input: SandboxValidationInput,
): Promise<SandboxValidationResult> {
  const patchPolicy = evaluatePatch(input.patch.manifest, "low", {
    protectedPaths: input.policy.protected_paths.map((value) =>
      value.replace(/\*\*$/, ""),
    ),
    dependencyAllowlist: input.policy.dependency_allowlist,
    maxChangedFiles: input.policy.limits.max_changed_files,
    maxChangedLines: input.policy.limits.max_changed_lines,
  });
  if (!patchPolicy.allowed) {
    throw new SandboxValidationError(patchPolicy.reasons.join(" "), []);
  }
  const sandbox = await Sandbox.create({
    source: { type: "tarball", url: input.archiveUrl },
    resources: { vcpus: 4 },
    timeout: input.policy.limits.sandbox_minutes * 60_000,
    networkPolicy: initialNetworkPolicy(),
    env: {
      FEEDBACKBOX_SYNTHETIC_TENANT: String(input.policy.preview_fixture.tenant),
      FEEDBACKBOX_PRODUCTION_ACCESS: "disabled",
    },
    tags: { product: "feedback-box", purpose: "wish-validation" },
  });
  const evidence: CommandEvidence[] = [];
  try {
    const installStarted = Date.now();
    const install = await sandbox.runCommand({
      cmd: input.policy.commands.install.command,
      args: input.policy.commands.install.args,
      cwd: input.directoryName,
    });
    const [installStdout, installStderr] = await Promise.all([
      install.stdout(),
      install.stderr(),
    ]);
    evidence.push({
      command: [
        input.policy.commands.install.command,
        ...input.policy.commands.install.args,
      ].join(" "),
      exitCode: install.exitCode,
      durationMs: Date.now() - installStarted,
      outputSummary: summary(installStdout, installStderr),
    });
    if (install.exitCode !== 0) {
      throw new SandboxValidationError(
        "Dependency installation failed.",
        evidence,
      );
    }

    await sandbox.updateNetworkPolicy("deny-all");
    await sandbox.writeFiles([
      {
        path: "/tmp/feedbackbox.patch",
        content: Buffer.from(input.patch.patch),
      },
      {
        path: `${input.directoryName}/.feedbackbox/synthetic-tenant.json`,
        content: Buffer.from(
          JSON.stringify(input.policy.preview_fixture, null, 2),
        ),
      },
    ]);
    for (const [command, args] of [
      ["git", ["apply", "--check", "/tmp/feedbackbox.patch"]],
      ["git", ["apply", "/tmp/feedbackbox.patch"]],
    ] as const) {
      const startedAt = Date.now();
      const result = await sandbox.runCommand({
        cmd: command,
        args: [...args],
        cwd: input.directoryName,
      });
      const [stdout, stderr] = await Promise.all([
        result.stdout(),
        result.stderr(),
      ]);
      evidence.push({
        command: `${command} ${args.join(" ")}`,
        exitCode: result.exitCode,
        durationMs: Date.now() - startedAt,
        outputSummary: summary(stdout, stderr),
      });
      if (result.exitCode !== 0) {
        throw new SandboxValidationError(
          "The generated patch could not be applied.",
          evidence,
        );
      }
    }
    for (const validation of input.policy.commands.validate) {
      const startedAt = Date.now();
      const result = await sandbox.runCommand({
        cmd: validation.command,
        args: validation.args,
        cwd: input.directoryName,
        timeoutMs: 8 * 60_000,
      });
      const [stdout, stderr] = await Promise.all([
        result.stdout(),
        result.stderr(),
      ]);
      evidence.push({
        command: [validation.command, ...validation.args].join(" "),
        exitCode: result.exitCode,
        durationMs: Date.now() - startedAt,
        outputSummary: summary(stdout, stderr),
      });
      if (result.exitCode !== 0) {
        throw new SandboxValidationError(
          `Validation failed: ${validation.command} ${validation.args.join(" ")}`,
          evidence,
        );
      }
    }
    return { commands: evidence, sandboxId: sandbox.name };
  } finally {
    await sandbox.stop().catch(() => undefined);
  }
}
