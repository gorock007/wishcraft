export type ISODate = string;

export type OperatorRole = "owner" | "admin" | "reviewer" | "viewer";

export type RequestStatus =
  | "clarifying"
  | "contract_ready"
  | "user_confirmed"
  | "building"
  | "validating"
  | "preview_ready"
  | "user_approved"
  | "team_review"
  | "merged"
  | "enabled"
  | "verified"
  | "closed"
  | "revision_requested"
  | "failed"
  | "rejected"
  | "spec_only";

export type FulfillmentType =
  | "guidance"
  | "bug"
  | "low_risk_build"
  | "reviewed_build"
  | "spec_only"
  | "rejected";

export type RiskLevel = "low" | "medium" | "high";

export type TargetScope =
  | { kind: "user"; userId: string }
  | { kind: "workspace"; workspaceId: string }
  | { kind: "cohort"; cohort: string }
  | { kind: "core" };

export type RequestSource = "widget" | "dashboard" | "seed";

export interface TenantBoundary {
  organizationId: string;
  projectId: string;
}

export interface HostIdentity extends TenantBoundary {
  userId: string;
  workspaceId?: string;
  traits: Record<string, string | number | boolean>;
  nonce: string;
}

export interface SelectedElementMetadata {
  tag: string;
  id?: string;
  role?: string;
  ariaLabel?: string;
  text?: string;
  selector?: string;
  rect?: { x: number; y: number; width: number; height: number };
}

export interface RecentEvent {
  name: string;
  at: ISODate;
  properties: Record<string, string | number | boolean>;
}

export interface RequestContextSnapshot {
  route: string;
  appVersion: string;
  language: string;
  plan: string;
  selectedElement?: SelectedElementMetadata;
  attachmentIds: string[];
  recentEvents: RecentEvent[];
  capturedAt: ISODate;
}

export interface WishRequest extends TenantBoundary {
  id: string;
  source: RequestSource;
  hostUserId: string;
  hostWorkspaceId?: string;
  title: string;
  initialPrompt: string;
  summary: string;
  status: RequestStatus;
  fulfillment: FulfillmentType;
  risk: RiskLevel;
  riskReasons: string[];
  preference: boolean;
  buildEligible: boolean;
  currentContractVersion: number | null;
  currentContractId?: string;
  clusterId?: string;
  featureId?: string;
  contextSnapshotId: string;
  createdAt: ISODate;
  updatedAt: ISODate;
  lastActivityAt: ISODate;
  unreadByTeam: boolean;
}

export interface RequestContract extends TenantBoundary {
  id: string;
  requestId: string;
  version: number;
  problem: string;
  desiredBehavior: string;
  targetScope: TargetScope;
  examples: string[];
  acceptanceChecks: string[];
  constraints: string[];
  risk: RiskLevel;
  riskReasons: string[];
  fulfillment: FulfillmentType;
  fingerprint: string;
  createdAt: ISODate;
  confirmedAt?: ISODate;
}

export interface RequestMessage extends TenantBoundary {
  id: string;
  requestId: string;
  role: "user" | "assistant" | "system";
  body: string;
  createdAt: ISODate;
  visibleToRequester: boolean;
}

export interface RequestEvent extends TenantBoundary {
  id: string;
  requestId: string;
  type: string;
  status: RequestStatus;
  label: string;
  detail?: string;
  actorType: "requester" | "operator" | "system" | "webhook";
  actorId?: string;
  createdAt: ISODate;
  idempotencyKey?: string;
}

export interface RequestCluster extends TenantBoundary {
  id: string;
  label: string;
  summary: string;
  requestIds: string[];
  reusableFeatureId?: string;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface UsageRecord {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
  reasoningTokens?: number;
}

export interface CommandEvidence {
  command: string;
  exitCode: number;
  durationMs: number;
  outputSummary: string;
}

export interface PatchManifest {
  changedFiles: Array<{
    path: string;
    additions: number;
    deletions: number;
  }>;
  addedDependencies: string[];
  totalChangedLines: number;
}

export interface CodeAgentOutput {
  patch: string;
  manifest: PatchManifest;
  commands: CommandEvidence[];
  previewInstructions: string[];
  riskNotes: string[];
  usage: UsageRecord;
  costUsd: number;
  sessionId?: string;
  failure?: {
    code: string;
    message: string;
    retryable: boolean;
  };
}

export interface BuildAttempt extends TenantBoundary {
  id: string;
  requestId: string;
  buildId: string;
  ordinal: number;
  provider: "claude" | "codex" | "simulator";
  promptVersion: string;
  contractId: string;
  baseCommit: string;
  status: "queued" | "running" | "succeeded" | "failed";
  budgetUsd: number;
  sandboxBudgetMinutes: number;
  persistedBeforeExecution: boolean;
  startedAt?: ISODate;
  finishedAt?: ISODate;
  usage?: UsageRecord;
  costUsd?: number;
  output?: CodeAgentOutput;
  failureCode?: string;
  failureMessage?: string;
  createdAt: ISODate;
}

export interface Build extends TenantBoundary {
  id: string;
  requestId: string;
  featureId?: string;
  status:
    | "queued"
    | "running"
    | "validating"
    | "preview_ready"
    | "failed"
    | "stale"
    | "accepted";
  baseCommit: string;
  headCommit?: string;
  attemptIds: string[];
  patchManifest?: PatchManifest;
  previewUrl?: string;
  pullRequestUrl?: string;
  pullRequestNumber?: number;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface Approval extends TenantBoundary {
  id: string;
  requestId: string;
  buildId?: string;
  stage: "generation" | "preview" | "engineering" | "targeting";
  decision: "approved" | "rejected" | "changes_requested";
  actorId: string;
  actorRole: OperatorRole | "requester";
  note?: string;
  createdAt: ISODate;
}

export interface FeatureTarget extends TenantBoundary {
  id: string;
  featureId: string;
  scope: TargetScope;
  enabled: boolean;
  disabledReason?: string;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface Feature extends TenantBoundary {
  id: string;
  key: string;
  name: string;
  description: string;
  status: "draft" | "merged" | "enabled" | "retired" | "killed";
  sourceRequestIds: string[];
  pullRequestUrl?: string;
  deploymentId?: string;
  files: string[];
  tests: string[];
  targetIds: string[];
  sevenDayActiveUsers: number;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface Artifact extends TenantBoundary {
  id: string;
  requestId: string;
  buildId?: string;
  kind: "screenshot" | "context" | "patch" | "log" | "test" | "preview";
  storageKey: string;
  private: true;
  contentType: string;
  sizeBytes: number;
  expiresAt: ISODate;
  createdAt: ISODate;
}

export interface AuditEvent extends TenantBoundary {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorType: "requester" | "operator" | "system" | "webhook";
  actorId?: string;
  metadata: Record<string, unknown>;
  createdAt: ISODate;
}

export interface PolicyDecision {
  fulfillment: FulfillmentType;
  risk: RiskLevel;
  riskReasons: string[];
  preference: boolean;
  buildEligible: boolean;
  constraints: string[];
  rejectionReason?: string;
  protectedCategory?: string;
}

export interface PatchPolicyResult {
  allowed: boolean;
  reasons: string[];
  requiresReview: boolean;
}

export interface RequestDetails {
  request: WishRequest;
  context: RequestContextSnapshot;
  messages: RequestMessage[];
  contracts: RequestContract[];
  events: RequestEvent[];
  builds: Build[];
  attempts: BuildAttempt[];
  approvals: Approval[];
  feature?: Feature;
  targets: FeatureTarget[];
}

export interface DashboardSnapshot {
  generatedAt: ISODate;
  requests: WishRequest[];
  clusters: RequestCluster[];
  features: Feature[];
  targets: FeatureTarget[];
  builds: Build[];
  attempts: BuildAttempt[];
  audit: AuditEvent[];
  metrics: {
    organicWishes: number;
    confirmedBuildEligible: number;
    interactivePreviews: number;
    mergedTargetedFeatures: number;
    medianHoursToPreview: number;
    previewApprovalRate: number;
    fallbackUsageRate: number;
    averageCostPerMergedFeature: number;
  };
}

export interface FeatureEvaluationContext extends TenantBoundary {
  userId: string;
  workspaceId?: string;
  cohorts?: string[];
}

export interface FeatureEvaluation {
  enabled: boolean;
  reason:
    | "user_target"
    | "workspace_target"
    | "cohort_target"
    | "core_target"
    | "default_off"
    | "kill_switch"
    | "entity_removed";
}
