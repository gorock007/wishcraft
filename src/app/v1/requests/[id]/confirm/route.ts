import { start } from "workflow/api";
import { confirmRequestSchema } from "@feedbackbox/core";
import { authenticateHostRequest, demoModeEnabled } from "@/lib/auth/host";
import { apiError } from "@/lib/http";
import { assertRequesterBuildCapacity } from "@/lib/build-capacity";
import { getDefaultBranchHead } from "@/lib/integrations/github";
import { repository } from "@/lib/store";
import { executeWishBuildPipeline } from "@/workflows/wish-build.pipeline";
import { wishLifecycleWorkflow } from "@/workflows/wish-lifecycle";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const identity = await authenticateHostRequest(request);
    const { id } = await params;
    const { contractId } = confirmRequestSchema.parse(await request.json());
    const beforeConfirmation = await repository.requestDetails(
      identity,
      id,
      identity.userId,
    );
    if (
      beforeConfirmation?.request.buildEligible &&
      beforeConfirmation.request.risk === "low"
    ) {
      await assertRequesterBuildCapacity(identity, identity.userId, id);
    }
    const result = await repository.confirmRequest(identity, id, contractId);
    let workflowRunId: string | undefined;
    const startProductionLifecycle =
      !demoModeEnabled() &&
      result.request.buildEligible &&
      ["user_confirmed", "team_review"].includes(result.request.status);
    if (result.shouldStartBuild || startProductionLifecycle) {
      const workflowInput = {
        organizationId: identity.organizationId,
        projectId: identity.projectId,
        requestId: id,
        contractId,
        baseCommit: demoModeEnabled()
          ? "demo-main"
          : await getDefaultBranchHead(),
      };
      if (demoModeEnabled()) {
        await executeWishBuildPipeline(workflowInput);
      } else {
        const run = await start(wishLifecycleWorkflow, [
          {
            ...workflowInput,
            requiresGenerationApproval: result.request.risk === "medium",
          },
        ]);
        workflowRunId = run.runId;
      }
    }
    const details = await repository.requestDetails(
      identity,
      id,
      identity.userId,
    );
    return Response.json({ ...result, workflowRunId, details });
  } catch (error) {
    return apiError(error);
  }
}
