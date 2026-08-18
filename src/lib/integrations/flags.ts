import "server-only";
import { vercelAdapter } from "@flags-sdk/vercel";
import { flag } from "flags/next";
import type {
  FeatureEvaluation,
  FeatureEvaluationContext,
} from "@feedbackbox/core";
import { repository } from "@/lib/store";

export interface FeatureFlagProvider {
  evaluate(
    key: string,
    context: FeatureEvaluationContext,
  ): Promise<FeatureEvaluation>;
}

export class RepositoryFlagProvider implements FeatureFlagProvider {
  evaluate(
    key: string,
    context: FeatureEvaluationContext,
  ): Promise<FeatureEvaluation> {
    return repository.evaluateFeature(key, context);
  }
}

export const wishWidgetFlag = process.env.FLAGS
  ? flag<boolean>({
      key: "fb_wish_widget",
      adapter: vercelAdapter(),
      defaultValue: false,
    })
  : flag<boolean>({
      key: "fb_wish_widget",
      defaultValue: false,
      decide: () => process.env.NEXT_PUBLIC_FEEDBACKBOX_DEMO_MODE !== "false",
    });

export const flagProvider: FeatureFlagProvider = new RepositoryFlagProvider();
