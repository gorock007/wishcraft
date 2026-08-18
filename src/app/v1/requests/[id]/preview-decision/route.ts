import { previewDecisionSchema } from "@feedbackbox/core";
import { authenticateHostRequest, demoModeEnabled } from "@/lib/auth/host";
import { apiError } from "@/lib/http";
import { repository } from "@/lib/store";
import {
  lifecycleHookToken,
  previewDecisionHook,
} from "@/workflows/wish-lifecycle.hooks";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const identity = await authenticateHostRequest(request);
    const { id } = await params;
    const input = previewDecisionSchema.parse(await request.json());
    const wish = await repository.previewDecision(identity, id, input);
    if (!demoModeEnabled() && wish.currentContractId) {
      await previewDecisionHook.resume(
        lifecycleHookToken("preview-decision", {
          organizationId: identity.organizationId,
          projectId: identity.projectId,
          requestId: id,
          contractId: wish.currentContractId,
        }),
        { decision: input.decision },
      );
    }
    return Response.json({ wish });
  } catch (error) {
    return apiError(error);
  }
}
