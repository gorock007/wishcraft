import { nanoid } from "nanoid";
import { operatorDecisionSchema } from "@feedbackbox/core";
import { demoModeEnabled } from "@/lib/auth/host";
import { requireOperator } from "@/lib/auth/operator";
import { apiError } from "@/lib/http";
import { assertRequesterBuildCapacity } from "@/lib/build-capacity";
import { finalizeFeatureReuse } from "@/lib/feature-reuse";
import { repository } from "@/lib/store";
import { executeWishBuildPipeline } from "@/workflows/wish-build.pipeline";
import {
  engineeringReviewHook,
  generationReviewHook,
  lifecycleHookToken,
} from "@/workflows/wish-lifecycle.hooks";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const operator = await requireOperator("reviewer");
    const { id } = await params;
    const input = operatorDecisionSchema.parse(await request.json());
    const details = await repository.requestDetails(operator, id);
    if (!details) return Response.json({ error: "not_found" }, { status: 404 });
    if (details.request.status !== "team_review") {
      throw new Error("This request is not waiting for a team decision.");
    }
    const generationStage = details.builds.length === 0;
    const contractId = details.request.currentContractId;
    if (!contractId) throw new Error("The current contract is missing.");
    const hookIdentity = {
      organizationId: operator.organizationId,
      projectId: operator.projectId,
      requestId: id,
      contractId,
    };
    if (generationStage && input.decision === "approve") {
      await assertRequesterBuildCapacity(
        operator,
        details.request.hostUserId,
        details.request.id,
      );
    }
    await repository.addApproval({
      organizationId: operator.organizationId,
      projectId: operator.projectId,
      id: `approval_${nanoid(12)}`,
      requestId: id,
      buildId: details.builds[0]?.id,
      stage: generationStage ? "generation" : "engineering",
      decision:
        input.decision === "approve"
          ? "approved"
          : input.decision === "request_changes"
            ? "changes_requested"
            : "rejected",
      actorId: operator.userId,
      actorRole: operator.role,
      note: input.note,
      createdAt: new Date().toISOString(),
    });
    if (input.decision !== "approve") {
      if (!demoModeEnabled()) {
        const hook = generationStage
          ? generationReviewHook
          : engineeringReviewHook;
        await hook.resume(
          lifecycleHookToken(
            generationStage ? "generation" : "engineering",
            hookIdentity,
          ),
          {
            decision: input.decision,
            actorId: operator.userId,
          },
        );
      }
      const status =
        input.decision === "reject" ? "rejected" : "revision_requested";
      const wish = await repository.transition(operator, id, status, {
        type: `review.${input.decision}`,
        label:
          input.decision === "reject"
            ? "Rejected by team review"
            : "Engineering changes requested",
        detail: input.note,
        actorType: "operator",
        actorId: operator.userId,
      });
      return Response.json({ wish });
    }
    if (!generationStage) {
      const reuseBuild = details.builds.find(
        (build) => build.featureId && build.attemptIds.length === 0,
      );
      if (!demoModeEnabled()) {
        await engineeringReviewHook.resume(
          lifecycleHookToken("engineering", hookIdentity),
          { decision: "approve", actorId: operator.userId },
        );
      }
      if (demoModeEnabled() && reuseBuild) {
        const reuse = await finalizeFeatureReuse(operator, id);
        const wish = await repository.requestDetails(operator, id);
        return Response.json({ wish: wish?.request, featureReuse: reuse });
      }
      const wish = await repository.transition(operator, id, "team_review", {
        type: "review.approved",
        label: "Engineering review approved; merge remains in GitHub",
        detail: input.note,
        actorType: "operator",
        actorId: operator.userId,
      });
      return Response.json({ wish, awaitingGitHubMerge: true });
    }
    const workflowInput = {
      organizationId: operator.organizationId,
      projectId: operator.projectId,
      requestId: id,
      contractId,
      baseCommit: "demo-main",
    };
    if (demoModeEnabled()) {
      await executeWishBuildPipeline(workflowInput);
    } else {
      await generationReviewHook.resume(
        lifecycleHookToken("generation", hookIdentity),
        { decision: "approve", actorId: operator.userId },
      );
    }
    return Response.json({ approved: true });
  } catch (error) {
    return apiError(error);
  }
}
