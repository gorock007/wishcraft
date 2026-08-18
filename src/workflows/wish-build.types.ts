import type { Build, TenantBoundary } from "@feedbackbox/core";

export interface WishBuildWorkflowInput extends TenantBoundary {
  requestId: string;
  contractId: string;
  baseCommit: string;
  regeneration?: number;
}

export interface WishBuildWorkflowResult {
  buildId: string;
  status: Build["status"];
  reusedFeatureId?: string;
  previewUrl?: string;
  pullRequestUrl?: string;
  failure?: string;
}
