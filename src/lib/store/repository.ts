import type {
  Approval,
  Build,
  BuildAttempt,
  DashboardSnapshot,
  Feature,
  FeatureEvaluation,
  FeatureEvaluationContext,
  FeatureTarget,
  HostIdentity,
  RequestCluster,
  RequestContract,
  RequestDetails,
  RequestEvent,
  RequestStatus,
  TenantBoundary,
  WishRequest,
} from "@feedbackbox/core";
import type {
  CreateRequestInput,
  PreviewDecisionInput,
} from "@feedbackbox/core";

export interface CreateRequestResult {
  request: WishRequest;
  contract?: RequestContract;
  followUpQuestions: string[];
}

export interface WishAnalysis {
  title: string;
  summary: string;
  problem: string;
  desiredBehavior: string;
  followUpQuestions: string[];
  examples: string[];
  acceptanceChecks: string[];
}

export interface ConfirmRequestResult {
  request: WishRequest;
  shouldStartBuild: boolean;
}

export interface CreateBuildInput extends TenantBoundary {
  requestId: string;
  contractId: string;
  baseCommit: string;
  provider: BuildAttempt["provider"];
  budgetUsd: number;
}

export interface CreateAttemptInput extends TenantBoundary {
  buildId: string;
  requestId: string;
  contractId: string;
  baseCommit: string;
  provider: BuildAttempt["provider"];
  ordinal: number;
  budgetUsd: number;
}

export interface CreateReuseBuildInput extends TenantBoundary {
  requestId: string;
  contractId: string;
  baseCommit: string;
  featureId: string;
  previewUrl: string;
  pullRequestUrl?: string;
}

export interface ClaimWebhookInput extends TenantBoundary {
  provider: string;
  deliveryId: string;
  eventType: string;
  payloadHash: string;
}

export type WebhookClaimResult = "claimed" | "duplicate" | "processing";

export interface FeedbackRepository {
  dashboard(boundary: TenantBoundary): Promise<DashboardSnapshot>;
  requestDetails(
    boundary: TenantBoundary,
    requestId: string,
    requesterId?: string,
  ): Promise<RequestDetails | null>;
  createRequest(
    identity: HostIdentity,
    input: CreateRequestInput,
    analysis?: WishAnalysis,
  ): Promise<CreateRequestResult>;
  clusterRequest(
    boundary: TenantBoundary,
    requestId: string,
    text: string,
    embedding?: number[],
  ): Promise<RequestCluster>;
  appendMessage(
    identity: HostIdentity,
    requestId: string,
    body: string,
    analysis?: WishAnalysis,
  ): Promise<CreateRequestResult>;
  confirmRequest(
    identity: HostIdentity,
    requestId: string,
    contractId: string,
  ): Promise<ConfirmRequestResult>;
  previewDecision(
    identity: HostIdentity,
    requestId: string,
    input: PreviewDecisionInput,
  ): Promise<WishRequest>;
  transition(
    boundary: TenantBoundary,
    requestId: string,
    status: RequestStatus,
    event: Omit<
      RequestEvent,
      keyof TenantBoundary | "id" | "requestId" | "status" | "createdAt"
    >,
  ): Promise<WishRequest>;
  createBuild(
    input: CreateBuildInput,
  ): Promise<{ build: Build; attempt: BuildAttempt }>;
  createReuseBuild(input: CreateReuseBuildInput): Promise<Build>;
  createAttempt(input: CreateAttemptInput): Promise<BuildAttempt>;
  completeAttempt(
    boundary: TenantBoundary,
    attemptId: string,
    attempt: Partial<BuildAttempt>,
    build: Partial<Build>,
  ): Promise<void>;
  addApproval(approval: Approval): Promise<void>;
  upsertFeature(feature: Feature, targets: FeatureTarget[]): Promise<void>;
  linkFeature(
    boundary: TenantBoundary,
    requestId: string,
    featureId: string,
  ): Promise<void>;
  evaluateFeature(
    featureKey: string,
    context: FeatureEvaluationContext,
  ): Promise<FeatureEvaluation>;
  removeHostUser(boundary: TenantBoundary, userId: string): Promise<void>;
  removeHostWorkspace(
    boundary: TenantBoundary,
    workspaceId: string,
  ): Promise<void>;
  claimWebhook(input: ClaimWebhookInput): Promise<WebhookClaimResult>;
  completeWebhook(input: ClaimWebhookInput): Promise<void>;
  failWebhook(input: ClaimWebhookInput, error: string): Promise<void>;
}
