import type {
  WishBuildWorkflowInput,
  WishBuildWorkflowResult,
} from "./wish-build.types";

export async function executeWishBuildStep(
  input: WishBuildWorkflowInput,
): Promise<WishBuildWorkflowResult> {
  "use step";
  const { executeWishBuildPipeline } = await import("./wish-build.pipeline");
  return executeWishBuildPipeline(input);
}

executeWishBuildStep.maxRetries = 0;

export async function finalizeFeatureReuseStep(input: {
  organizationId: string;
  projectId: string;
  requestId: string;
}) {
  "use step";
  const { finalizeFeatureReuse } = await import("@/lib/feature-reuse");
  return finalizeFeatureReuse(input, input.requestId);
}

finalizeFeatureReuseStep.maxRetries = 0;
