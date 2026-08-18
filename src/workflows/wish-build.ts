import { executeWishBuildStep } from "./wish-build.step";
import type {
  WishBuildWorkflowInput,
  WishBuildWorkflowResult,
} from "./wish-build.types";

export type {
  WishBuildWorkflowInput,
  WishBuildWorkflowResult,
} from "./wish-build.types";

export async function wishBuildWorkflow(
  input: WishBuildWorkflowInput,
): Promise<WishBuildWorkflowResult> {
  "use workflow";
  return executeWishBuildStep(input);
}
