import type { Build } from "@feedbackbox/core";
import {
  engineeringReviewHook,
  generationReviewHook,
  githubMergeHook,
  lifecycleHookToken,
  previewDecisionHook,
  previewReadyHook,
  productionDeploymentHook,
} from "./wish-lifecycle.hooks";
import {
  executeWishBuildStep,
  finalizeFeatureReuseStep,
} from "./wish-build.step";
import type { WishBuildWorkflowInput } from "./wish-build.types";

export interface WishLifecycleWorkflowInput extends WishBuildWorkflowInput {
  requiresGenerationApproval: boolean;
}

export interface WishLifecycleWorkflowResult {
  buildId?: string;
  status:
    | Build["status"]
    | "generation_rejected"
    | "revision_requested"
    | "requester_rejected"
    | "engineering_rejected"
    | "merged"
    | "enabled"
    | "deduplicated";
}

export async function wishLifecycleWorkflow(
  input: WishLifecycleWorkflowInput,
): Promise<WishLifecycleWorkflowResult> {
  "use workflow";

  const generation = input.requiresGenerationApproval
    ? generationReviewHook.create({
        token: lifecycleHookToken("generation", input),
        metadata: { requestId: input.requestId },
      })
    : undefined;
  const previewReady = previewReadyHook.create({
    token: lifecycleHookToken("preview-ready", input),
    metadata: { requestId: input.requestId },
  });
  const previewDecision = previewDecisionHook.create({
    token: lifecycleHookToken("preview-decision", input),
    metadata: { requestId: input.requestId },
  });
  const engineeringReview = engineeringReviewHook.create({
    token: lifecycleHookToken("engineering", input),
    metadata: { requestId: input.requestId },
  });
  const githubMerge = githubMergeHook.create({
    token: lifecycleHookToken("github-merge", input),
    metadata: { requestId: input.requestId },
  });
  const productionDeployment = productionDeploymentHook.create({
    token: lifecycleHookToken("production-deployment", input),
    metadata: { requestId: input.requestId },
  });

  for (const hook of [
    generation,
    previewReady,
    previewDecision,
    engineeringReview,
    githubMerge,
    productionDeployment,
  ]) {
    if (hook && (await hook.getConflict())) {
      return { status: "deduplicated" };
    }
  }

  if (generation) {
    const review = await generation;
    if (review.decision !== "approve") {
      return { status: "generation_rejected" };
    }
  }

  const build = await executeWishBuildStep(input);
  if (build.status === "failed") {
    return { buildId: build.buildId, status: "failed" };
  }
  if (build.status === "validating") {
    const preview = await previewReady;
    if (!preview.ready) {
      return { buildId: build.buildId, status: "failed" };
    }
  }

  const requesterDecision = await previewDecision;
  if (requesterDecision.decision === "revise") {
    return { buildId: build.buildId, status: "revision_requested" };
  }
  if (requesterDecision.decision === "reject") {
    return { buildId: build.buildId, status: "requester_rejected" };
  }

  const engineering = await engineeringReview;
  if (engineering.decision !== "approve") {
    return { buildId: build.buildId, status: "engineering_rejected" };
  }
  if (build.reusedFeatureId) {
    const reuse = await finalizeFeatureReuseStep(input);
    if (reuse.status === "enabled") {
      return { buildId: build.buildId, status: "enabled" };
    }
    if (reuse.status === "conflict") {
      return { buildId: build.buildId, status: "merged" };
    }
    const deployment = await productionDeployment;
    return {
      buildId: build.buildId,
      status: deployment.succeeded ? "enabled" : "failed",
    };
  }
  const merge = await githubMerge;
  if (!merge.merged) {
    return { buildId: build.buildId, status: "failed" };
  }
  const deployment = await productionDeployment;
  return {
    buildId: build.buildId,
    status: deployment.succeeded ? "enabled" : "failed",
  };
}
