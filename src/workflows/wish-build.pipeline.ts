import { nanoid } from "nanoid";
import {
  evaluatePatch,
  targetScopesEqual,
  type Build,
  type BuildAttempt,
  type CodeAgentOutput,
  type Feature,
  type FeatureTarget,
  type RequestContract,
  type TenantBoundary,
} from "@feedbackbox/core";
import { codeAgent, CodeAgentExecutionError } from "@/lib/code-agents";
import { findReusableFeature } from "@/lib/clustering";
import { demoModeEnabled } from "@/lib/auth/host";
import {
  createDraftPullRequest,
  getDefaultBranchHead,
  StaleRepositoryBaseError,
} from "@/lib/integrations/github";
import { findVercelPreview } from "@/lib/integrations/vercel";
import { loadPolicyManifest } from "@/lib/policy-manifest";
import { repository } from "@/lib/store";
import {
  SandboxValidationError,
  validateInSandbox,
} from "@/lib/sandbox/runner";
import type {
  WishBuildWorkflowInput,
  WishBuildWorkflowResult,
} from "./wish-build.types";

function runtimeWorkspace(): string {
  const workspace = process.env.FEEDBACKBOX_AGENT_WORKSPACE;
  if (!workspace) {
    if (demoModeEnabled()) return process.cwd();
    throw new Error(
      "FEEDBACKBOX_AGENT_WORKSPACE must point to an isolated staged checkout.",
    );
  }
  if (!demoModeEnabled() && workspace === process.cwd()) {
    throw new Error(
      "A production code agent cannot use the control-plane working directory.",
    );
  }
  return workspace;
}

async function stageFeature(
  boundary: TenantBoundary,
  requestId: string,
  build: Build,
  output: CodeAgentOutput,
  pullRequestUrl?: string,
): Promise<Feature> {
  const details = await repository.requestDetails(boundary, requestId);
  if (!details)
    throw new Error("The request disappeared while staging its feature.");
  const contract = details.contracts.find(
    (candidate) => candidate.id === details.request.currentContractId,
  );
  if (!contract) throw new Error("The confirmed contract was not found.");
  const snapshot = await repository.dashboard(boundary);
  const reusable = findReusableFeature(contract, snapshot.features);
  const timestamp = new Date().toISOString();
  const featureId = reusable?.id ?? `feat_${nanoid(12)}`;
  const existingTarget = reusable
    ? snapshot.targets.find(
        (candidate) =>
          candidate.featureId === reusable.id &&
          targetScopesEqual(candidate.scope, contract.targetScope),
      )
    : undefined;
  const target: FeatureTarget =
    existingTarget ??
    ({
      ...boundary,
      id: `target_${nanoid(12)}`,
      featureId,
      scope: contract.targetScope,
      enabled: false,
      disabledReason:
        "Waiting for merge and a successful production deployment webhook",
      createdAt: timestamp,
      updatedAt: timestamp,
    } satisfies FeatureTarget);
  const feature: Feature = reusable
    ? {
        ...reusable,
        sourceRequestIds: [
          ...new Set([...reusable.sourceRequestIds, requestId]),
        ],
        targetIds: [...new Set([...reusable.targetIds, target.id])],
        pullRequestUrl: reusable.pullRequestUrl ?? pullRequestUrl,
        updatedAt: timestamp,
      }
    : {
        ...boundary,
        id: featureId,
        key: `fb_${featureId}`,
        name: details.request.title,
        description: details.request.summary,
        status: "draft",
        sourceRequestIds: [requestId],
        pullRequestUrl,
        files: output.manifest.changedFiles.map((file) => file.path),
        tests: output.commands
          .filter((command) => command.exitCode === 0)
          .map((command) => command.command),
        targetIds: [target.id],
        sevenDayActiveUsers: 0,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
  await repository.upsertFeature(feature, existingTarget ? [] : [target]);
  await repository.linkFeature(boundary, requestId, feature.id);
  return feature;
}

async function reuseExistingFeature(
  input: WishBuildWorkflowInput,
  contract: RequestContract,
): Promise<WishBuildWorkflowResult | undefined> {
  const snapshot = await repository.dashboard(input);
  const reusable = findReusableFeature(contract, snapshot.features);
  if (!reusable) return undefined;
  const sourceBuild = snapshot.builds.find(
    (candidate) =>
      Boolean(candidate.previewUrl) &&
      reusable.sourceRequestIds.includes(candidate.requestId),
  );
  if (!sourceBuild?.previewUrl) return undefined;

  const appUrl = process.env.FEEDBACKBOX_APP_URL ?? "http://localhost:3000";
  const previewUrl = demoModeEnabled()
    ? `${appUrl}/demo/preview/${input.requestId}`
    : sourceBuild.previewUrl;
  const pullRequestUrl = reusable.pullRequestUrl ?? sourceBuild.pullRequestUrl;
  const build = await repository.createReuseBuild({
    ...input,
    featureId: reusable.id,
    previewUrl,
    pullRequestUrl,
  });
  const timestamp = new Date().toISOString();
  await repository.upsertFeature(
    {
      ...reusable,
      sourceRequestIds: [
        ...new Set([...reusable.sourceRequestIds, input.requestId]),
      ],
      updatedAt: timestamp,
    },
    [],
  );
  await repository.linkFeature(input, input.requestId, reusable.id);
  await repository.transition(input, input.requestId, "building", {
    type: "feature.reuse_started",
    label: "Reusable feature matched",
    detail: `Reusing ${reusable.name}; no duplicate code generation was started.`,
    actorType: "system",
  });
  await repository.transition(input, input.requestId, "validating", {
    type: "feature.reuse_validated",
    label: "Existing implementation validated",
    detail:
      "The existing feature, preview, and pull request evidence were linked.",
    actorType: "system",
  });
  await repository.transition(input, input.requestId, "preview_ready", {
    type: "preview.reused",
    label: "Existing feature preview ready",
    detail:
      "This preview uses the reusable implementation with synthetic data.",
    actorType: "system",
  });
  return {
    buildId: build.id,
    status: "preview_ready",
    reusedFeatureId: reusable.id,
    previewUrl,
    pullRequestUrl,
  };
}

async function executeAttempt(
  input: WishBuildWorkflowInput,
  build: Build,
  attempt: BuildAttempt,
  repairNotes: string[],
  resumeSessionId?: string,
): Promise<{
  output: CodeAgentOutput;
  previewUrl?: string;
  pullRequestUrl?: string;
}> {
  const details = await repository.requestDetails(input, input.requestId);
  if (!details) throw new Error("Request not found.");
  const contract = details.contracts.find(
    (candidate) => candidate.id === input.contractId,
  );
  if (!contract?.confirmedAt)
    throw new Error("A confirmed immutable contract is required.");
  const policy = await loadPolicyManifest();
  const startedAt = new Date().toISOString();
  await repository.completeAttempt(
    input,
    attempt.id,
    { status: "running", startedAt },
    { status: "running" },
  );
  const agent = codeAgent(attempt.provider);
  const output = await agent.run({
    contract,
    context: details.context,
    repository: {
      baseCommit: input.baseCommit,
      workspacePath: runtimeWorkspace(),
      archiveUrl: process.env.FEEDBACKBOX_REPOSITORY_ARCHIVE_URL,
      directoryName: process.env.FEEDBACKBOX_REPOSITORY_DIRECTORY,
    },
    policy,
    fixture: policy.preview_fixture,
    budgetUsd: Math.min(attempt.budgetUsd, policy.limits.max_cost_usd),
    repairNotes,
    resumeSessionId,
  });
  const patchPolicy = evaluatePatch(output.manifest, contract.risk, {
    protectedPaths: policy.protected_paths.map((value) =>
      value.replace(/\*\*$/, ""),
    ),
    dependencyAllowlist: policy.dependency_allowlist,
    maxChangedFiles: policy.limits.max_changed_files,
    maxChangedLines: policy.limits.max_changed_lines,
  });
  if (!patchPolicy.allowed) {
    throw new CodeAgentExecutionError(
      patchPolicy.reasons.join(" "),
      "invalid_patch",
      true,
      output.sessionId,
      output.usage,
      output.costUsd,
      output,
    );
  }
  await repository.transition(input, input.requestId, "validating", {
    type: "build.validating",
    label: "Patch is being validated",
    detail: `${output.manifest.changedFiles.length} files, ${output.manifest.totalChangedLines} changed lines`,
    actorType: "system",
  });
  let commands = output.commands;
  if (!demoModeEnabled()) {
    const archiveUrl = process.env.FEEDBACKBOX_REPOSITORY_ARCHIVE_URL;
    const directoryName = process.env.FEEDBACKBOX_REPOSITORY_DIRECTORY;
    if (!archiveUrl || !directoryName) {
      throw new Error(
        "A private staged repository archive is required for sandbox validation.",
      );
    }
    try {
      const validation = await validateInSandbox({
        archiveUrl,
        directoryName,
        patch: output,
        policy,
      });
      commands = validation.commands;
    } catch (error) {
      if (error instanceof SandboxValidationError) {
        const failedOutput = { ...output, commands: error.evidence };
        throw new CodeAgentExecutionError(
          error.message,
          "sandbox_validation_failed",
          true,
          output.sessionId,
          output.usage,
          output.costUsd,
          failedOutput,
        );
      }
      throw error;
    }
  }
  const normalizedOutput = { ...output, commands };
  let pullRequestUrl: string | undefined;
  let previewUrl: string | undefined;
  let pullRequestNumber: number | undefined;
  let headCommit: string | undefined;
  if (demoModeEnabled()) {
    const appUrl = process.env.FEEDBACKBOX_APP_URL ?? "http://localhost:3000";
    pullRequestUrl = `${appUrl}/demo/pull-request/${build.id}`;
    previewUrl = `${appUrl}/demo/preview/${input.requestId}`;
    pullRequestNumber = 900 + Math.floor(Math.random() * 99);
    headCommit = `demo_${nanoid(7)}`;
  } else {
    const pullRequest = await createDraftPullRequest({
      requestId: input.requestId,
      title: details.request.title,
      body: [
        "Generated from a confirmed Feedback Box contract.",
        "",
        `Contract fingerprint: ${contract.fingerprint}`,
        `Target: ${JSON.stringify(contract.targetScope)}`,
        "",
        "The requester approved intent separately. An authorized engineer must review and merge this draft.",
      ].join("\n"),
      baseCommit: input.baseCommit,
      workspacePath: runtimeWorkspace(),
      manifest: normalizedOutput.manifest,
    });
    pullRequestUrl = pullRequest.url;
    pullRequestNumber = pullRequest.number;
    headCommit = pullRequest.headCommit;
    const preview = await findVercelPreview(pullRequest.headCommit);
    if (preview?.ready) previewUrl = preview.url;
  }
  await repository.completeAttempt(
    input,
    attempt.id,
    {
      status: "succeeded",
      finishedAt: new Date().toISOString(),
      usage: normalizedOutput.usage,
      costUsd: normalizedOutput.costUsd,
      output: normalizedOutput,
    },
    {
      status: previewUrl ? "preview_ready" : "validating",
      headCommit,
      patchManifest: normalizedOutput.manifest,
      previewUrl,
      pullRequestUrl,
      pullRequestNumber,
    },
  );
  const feature = await stageFeature(
    input,
    input.requestId,
    {
      ...build,
      headCommit,
      patchManifest: normalizedOutput.manifest,
      previewUrl,
      pullRequestUrl,
      pullRequestNumber,
    },
    normalizedOutput,
    pullRequestUrl,
  );
  await repository.completeAttempt(
    input,
    attempt.id,
    {},
    { featureId: feature.id },
  );
  if (previewUrl) {
    await repository.transition(input, input.requestId, "preview_ready", {
      type: "preview.ready",
      label: "Interactive preview ready",
      detail:
        "The preview uses a synthetic tenant and contains no production data.",
      actorType: "system",
    });
  }
  return { output: normalizedOutput, previewUrl, pullRequestUrl };
}

export async function executeWishBuildPipeline(
  input: WishBuildWorkflowInput,
): Promise<WishBuildWorkflowResult> {
  const details = await repository.requestDetails(input, input.requestId);
  if (!details || details.request.currentContractId !== input.contractId) {
    throw new Error("The current request contract could not be loaded.");
  }
  const contract = details.contracts.find(
    (candidate) => candidate.id === input.contractId,
  );
  if (!contract?.confirmedAt) {
    throw new Error("A confirmed immutable contract is required.");
  }
  const reused = await reuseExistingFeature(input, contract);
  if (reused) return reused;
  const providers: BuildAttempt["provider"][] = demoModeEnabled()
    ? ["simulator"]
    : ["claude", "claude", "codex"];
  const { build, attempt: initialAttempt } = await repository.createBuild({
    ...input,
    provider: providers[0]!,
    budgetUsd: 10,
  });
  let attempt = initialAttempt;
  const failures: string[] = [];
  let repairSessionId: string | undefined;
  for (let index = 0; index < providers.length; index += 1) {
    if (index > 0) {
      await repository.transition(input, input.requestId, "building", {
        type:
          index === providers.length - 1 ? "build.fallback" : "build.repair",
        label:
          index === providers.length - 1
            ? "Fallback agent started"
            : "Primary repair started",
        detail: failures.at(-1),
        actorType: "system",
      });
      attempt = await repository.createAttempt({
        ...input,
        buildId: build.id,
        provider: providers[index]!,
        ordinal: index + 1,
        budgetUsd: 10,
      });
    }
    try {
      const result = await executeAttempt(
        input,
        build,
        attempt,
        failures,
        index > 0 && providers[index] === providers[index - 1]
          ? repairSessionId
          : undefined,
      );
      return {
        buildId: build.id,
        status: result.previewUrl ? "preview_ready" : "validating",
        previewUrl: result.previewUrl,
        pullRequestUrl: result.pullRequestUrl,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown build failure";
      failures.push(message);
      const stale = error instanceof StaleRepositoryBaseError;
      if (error instanceof CodeAgentExecutionError) {
        repairSessionId = error.sessionId;
      }
      await repository.completeAttempt(
        input,
        attempt.id,
        {
          status: "failed",
          finishedAt: new Date().toISOString(),
          failureCode:
            error instanceof CodeAgentExecutionError
              ? error.code
              : stale
                ? "stale_base"
                : "build_failed",
          failureMessage: message,
          usage:
            error instanceof CodeAgentExecutionError ? error.usage : undefined,
          costUsd:
            error instanceof CodeAgentExecutionError
              ? error.costUsd
              : undefined,
          output:
            error instanceof CodeAgentExecutionError ? error.output : undefined,
        },
        { status: stale ? "stale" : "failed" },
      );
      await repository.transition(input, input.requestId, "failed", {
        type: "build.failed",
        label: "Build attempt failed safely",
        detail: message,
        actorType: "system",
      });
      if (stale) {
        const regeneration = input.regeneration ?? 0;
        if (regeneration < 1) {
          const freshBaseCommit = await getDefaultBranchHead();
          if (freshBaseCommit !== input.baseCommit) {
            return executeWishBuildPipeline({
              ...input,
              baseCommit: freshBaseCommit,
              regeneration: regeneration + 1,
            });
          }
        }
        break;
      }
    }
  }
  await repository.transition(input, input.requestId, "spec_only", {
    type: "build.spec_fallback",
    label: "Returned as an engineering-ready specification",
    detail: failures.join(" | ").slice(0, 1_500),
    actorType: "system",
  });
  return {
    buildId: build.id,
    status: "failed",
    failure: failures.join(" | "),
  };
}
