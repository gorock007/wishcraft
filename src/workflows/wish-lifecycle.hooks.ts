import { defineHook } from "workflow";
import type { TenantBoundary } from "@feedbackbox/core";

export interface LifecycleHookIdentity extends TenantBoundary {
  requestId: string;
  contractId: string;
}

export type ReviewHookPayload = {
  decision: "approve" | "reject" | "request_changes";
  actorId: string;
};

export type PreviewHookPayload = {
  decision: "approve" | "revise" | "reject";
};

export const generationReviewHook = defineHook<ReviewHookPayload>();
export const previewReadyHook = defineHook<{
  ready: boolean;
  previewUrl?: string;
}>();
export const previewDecisionHook = defineHook<PreviewHookPayload>();
export const engineeringReviewHook = defineHook<ReviewHookPayload>();
export const githubMergeHook = defineHook<{
  merged: boolean;
  headCommit?: string;
}>();
export const productionDeploymentHook = defineHook<{
  succeeded: boolean;
  deploymentId?: string;
  url?: string;
}>();

export function lifecycleHookToken(
  stage:
    | "generation"
    | "preview-ready"
    | "preview-decision"
    | "engineering"
    | "github-merge"
    | "production-deployment",
  identity: LifecycleHookIdentity,
): string {
  return [
    "feedbackbox",
    stage,
    identity.organizationId,
    identity.projectId,
    identity.requestId,
    identity.contractId,
  ].join(":");
}
