import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  vector,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type {
  CodeAgentOutput,
  CommandEvidence,
  FeatureEvaluation,
  PatchManifest,
  RecentEvent,
  RequestContextSnapshot,
  TargetScope,
  UsageRecord,
} from "@feedbackbox/core";

const tenant = {
  organizationId: text("organization_id").notNull(),
  projectId: text("project_id").notNull(),
};

const lifecycle = {
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
    .notNull()
    .defaultNow(),
};

export const organizations = pgTable("organizations", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  clerkOrganizationId: text("clerk_organization_id").unique(),
  ...lifecycle,
});

export const projects = pgTable(
  "projects",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    opaqueKey: text("opaque_key").notNull().unique(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    hostName: text("host_name").notNull(),
    repository: text("repository"),
    defaultBranch: text("default_branch").notNull().default("main"),
    dailyWishLimit: integer("daily_wish_limit").notNull().default(3),
    activeBuildLimit: integer("active_build_limit").notNull().default(1),
    mutationLeaseId: text("mutation_lease_id"),
    mutationLeaseExpiresAt: timestamp("mutation_lease_expires_at", {
      withTimezone: true,
      mode: "string",
    }),
    ...lifecycle,
  },
  (table) => [
    uniqueIndex("projects_org_slug_unique").on(
      table.organizationId,
      table.slug,
    ),
  ],
);

export const projectMembers = pgTable(
  "project_members",
  {
    id: text("id").primaryKey(),
    ...tenant,
    clerkUserId: text("clerk_user_id").notNull(),
    role: text("role").notNull(),
    ...lifecycle,
  },
  (table) => [
    uniqueIndex("project_members_unique").on(
      table.organizationId,
      table.projectId,
      table.clerkUserId,
    ),
  ],
);

export const hostWorkspaces = pgTable(
  "host_workspaces",
  {
    id: text("id").primaryKey(),
    ...tenant,
    externalId: text("external_id").notNull(),
    displayName: text("display_name"),
    active: boolean("active").notNull().default(true),
    removedAt: timestamp("removed_at", { withTimezone: true, mode: "string" }),
    ...lifecycle,
  },
  (table) => [
    uniqueIndex("host_workspaces_external_unique").on(
      table.organizationId,
      table.projectId,
      table.externalId,
    ),
  ],
);

export const hostUsers = pgTable(
  "host_users",
  {
    id: text("id").primaryKey(),
    ...tenant,
    externalId: text("external_id").notNull(),
    workspaceId: text("workspace_id"),
    traits: jsonb("traits")
      .$type<Record<string, string | number | boolean>>()
      .notNull()
      .default({}),
    active: boolean("active").notNull().default(true),
    removedAt: timestamp("removed_at", { withTimezone: true, mode: "string" }),
    ...lifecycle,
  },
  (table) => [
    uniqueIndex("host_users_external_unique").on(
      table.organizationId,
      table.projectId,
      table.externalId,
    ),
  ],
);

export const contextSnapshots = pgTable(
  "context_snapshots",
  {
    id: text("id").primaryKey(),
    ...tenant,
    hostUserId: text("host_user_id").notNull(),
    route: text("route").notNull(),
    appVersion: text("app_version").notNull(),
    language: text("language").notNull(),
    plan: text("plan").notNull(),
    selectedElement:
      jsonb("selected_element").$type<
        RequestContextSnapshot["selectedElement"]
      >(),
    attachmentIds: jsonb("attachment_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    recentEvents: jsonb("recent_events")
      .$type<RecentEvent[]>()
      .notNull()
      .default([]),
    capturedAt: timestamp("captured_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("context_tenant_user_idx").on(table.projectId, table.hostUserId),
  ],
);

export const requests = pgTable(
  "requests",
  {
    id: text("id").primaryKey(),
    ...tenant,
    source: text("source").notNull(),
    hostUserId: text("host_user_id").notNull(),
    hostWorkspaceId: text("host_workspace_id"),
    title: text("title").notNull(),
    initialPrompt: text("initial_prompt").notNull(),
    summary: text("summary").notNull(),
    status: text("status").notNull(),
    fulfillment: text("fulfillment").notNull(),
    risk: text("risk").notNull(),
    riskReasons: jsonb("risk_reasons").$type<string[]>().notNull().default([]),
    preference: boolean("preference").notNull().default(false),
    buildEligible: boolean("build_eligible").notNull().default(false),
    currentContractVersion: integer("current_contract_version"),
    currentContractId: text("current_contract_id"),
    contextSnapshotId: text("context_snapshot_id").notNull(),
    clusterId: text("cluster_id"),
    featureId: text("feature_id"),
    unreadByTeam: boolean("unread_by_team").notNull().default(true),
    lastActivityAt: timestamp("last_activity_at", {
      withTimezone: true,
      mode: "string",
    })
      .notNull()
      .defaultNow(),
    ...lifecycle,
  },
  (table) => [
    index("requests_tenant_status_idx").on(
      table.organizationId,
      table.projectId,
      table.status,
    ),
    index("requests_tenant_user_idx").on(table.projectId, table.hostUserId),
  ],
);

export const requestMessages = pgTable(
  "request_messages",
  {
    id: text("id").primaryKey(),
    ...tenant,
    requestId: text("request_id").notNull(),
    role: text("role").notNull(),
    body: text("body").notNull(),
    visibleToRequester: boolean("visible_to_requester").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("messages_request_idx").on(table.projectId, table.requestId),
  ],
);

export const contractVersions = pgTable(
  "contract_versions",
  {
    id: text("id").primaryKey(),
    ...tenant,
    requestId: text("request_id").notNull(),
    version: integer("version").notNull(),
    problem: text("problem").notNull(),
    desiredBehavior: text("desired_behavior").notNull(),
    targetScope: jsonb("target_scope").$type<TargetScope>().notNull(),
    examples: jsonb("examples").$type<string[]>().notNull().default([]),
    acceptanceChecks: jsonb("acceptance_checks").$type<string[]>().notNull(),
    constraints: jsonb("constraints").$type<string[]>().notNull().default([]),
    risk: text("risk").notNull(),
    riskReasons: jsonb("risk_reasons").$type<string[]>().notNull().default([]),
    fulfillment: text("fulfillment").notNull(),
    fingerprint: text("fingerprint").notNull(),
    confirmedAt: timestamp("confirmed_at", {
      withTimezone: true,
      mode: "string",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("contract_request_version_unique").on(
      table.projectId,
      table.requestId,
      table.version,
    ),
    uniqueIndex("contract_fingerprint_unique").on(
      table.projectId,
      table.fingerprint,
    ),
  ],
);

export const requestEvents = pgTable(
  "request_events",
  {
    id: text("id").primaryKey(),
    ...tenant,
    requestId: text("request_id").notNull(),
    type: text("type").notNull(),
    status: text("status").notNull(),
    label: text("label").notNull(),
    detail: text("detail"),
    actorType: text("actor_type").notNull(),
    actorId: text("actor_id"),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("events_request_created_idx").on(
      table.projectId,
      table.requestId,
      table.createdAt,
    ),
    uniqueIndex("events_idempotency_unique")
      .on(table.projectId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
  ],
);

export const requestClusters = pgTable(
  "request_clusters",
  {
    id: text("id").primaryKey(),
    ...tenant,
    label: text("label").notNull(),
    summary: text("summary").notNull(),
    embedding: vector("embedding", { dimensions: 1536 }),
    requestIds: jsonb("request_ids").$type<string[]>().notNull().default([]),
    reusableFeatureId: text("reusable_feature_id"),
    ...lifecycle,
  },
  (table) => [
    index("clusters_embedding_hnsw_idx").using(
      "hnsw",
      table.embedding.op("vector_cosine_ops"),
    ),
  ],
);

export const features = pgTable(
  "features",
  {
    id: text("id").primaryKey(),
    ...tenant,
    key: text("key").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    status: text("status").notNull(),
    sourceRequestIds: jsonb("source_request_ids").$type<string[]>().notNull(),
    pullRequestUrl: text("pull_request_url"),
    deploymentId: text("deployment_id"),
    files: jsonb("files").$type<string[]>().notNull().default([]),
    tests: jsonb("tests").$type<string[]>().notNull().default([]),
    targetIds: jsonb("target_ids").$type<string[]>().notNull().default([]),
    sevenDayActiveUsers: integer("seven_day_active_users").notNull().default(0),
    killedAt: timestamp("killed_at", { withTimezone: true, mode: "string" }),
    retiredAt: timestamp("retired_at", { withTimezone: true, mode: "string" }),
    ...lifecycle,
  },
  (table) => [
    uniqueIndex("features_key_unique").on(table.projectId, table.key),
  ],
);

export const featureTargets = pgTable(
  "feature_targets",
  {
    id: text("id").primaryKey(),
    ...tenant,
    featureId: text("feature_id").notNull(),
    scope: jsonb("scope").$type<TargetScope>().notNull(),
    enabled: boolean("enabled").notNull().default(false),
    disabledReason: text("disabled_reason"),
    lastEvaluation: jsonb("last_evaluation").$type<FeatureEvaluation>(),
    ...lifecycle,
  },
  (table) => [
    index("feature_targets_feature_idx").on(table.projectId, table.featureId),
  ],
);

export const builds = pgTable(
  "builds",
  {
    id: text("id").primaryKey(),
    ...tenant,
    requestId: text("request_id").notNull(),
    featureId: text("feature_id"),
    status: text("status").notNull(),
    baseCommit: text("base_commit").notNull(),
    headCommit: text("head_commit"),
    attemptIds: jsonb("attempt_ids").$type<string[]>().notNull().default([]),
    patchManifest: jsonb("patch_manifest").$type<PatchManifest>(),
    previewUrl: text("preview_url"),
    pullRequestUrl: text("pull_request_url"),
    pullRequestNumber: integer("pull_request_number"),
    staleReason: text("stale_reason"),
    ...lifecycle,
  },
  (table) => [index("builds_request_idx").on(table.projectId, table.requestId)],
);

export const buildAttempts = pgTable(
  "build_attempts",
  {
    id: text("id").primaryKey(),
    ...tenant,
    requestId: text("request_id").notNull(),
    buildId: text("build_id").notNull(),
    ordinal: integer("ordinal").notNull(),
    provider: text("provider").notNull(),
    promptVersion: text("prompt_version").notNull(),
    contractId: text("contract_id").notNull(),
    baseCommit: text("base_commit").notNull(),
    status: text("status").notNull(),
    budgetUsdCents: integer("budget_usd_cents").notNull(),
    sandboxBudgetMinutes: integer("sandbox_budget_minutes").notNull(),
    persistedBeforeExecution: boolean("persisted_before_execution").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "string" }),
    finishedAt: timestamp("finished_at", {
      withTimezone: true,
      mode: "string",
    }),
    usage: jsonb("usage").$type<UsageRecord>(),
    costUsdMicros: bigint("cost_usd_micros", { mode: "number" }),
    output: jsonb("output").$type<CodeAgentOutput>(),
    failureCode: text("failure_code"),
    failureMessage: text("failure_message"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("attempt_build_ordinal_unique").on(
      table.projectId,
      table.buildId,
      table.ordinal,
    ),
  ],
);

export const buildCommands = pgTable("build_commands", {
  id: text("id").primaryKey(),
  ...tenant,
  attemptId: text("attempt_id").notNull(),
  evidence: jsonb("evidence").$type<CommandEvidence>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .notNull()
    .defaultNow(),
});

export const artifacts = pgTable(
  "artifacts",
  {
    id: text("id").primaryKey(),
    ...tenant,
    requestId: text("request_id").notNull(),
    buildId: text("build_id"),
    kind: text("kind").notNull(),
    storageKey: text("storage_key").notNull(),
    private: boolean("private").notNull().default(true),
    contentType: text("content_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("artifacts_retention_idx").on(table.projectId, table.expiresAt),
  ],
);

export const approvals = pgTable(
  "approvals",
  {
    id: text("id").primaryKey(),
    ...tenant,
    requestId: text("request_id").notNull(),
    buildId: text("build_id"),
    stage: text("stage").notNull(),
    decision: text("decision").notNull(),
    actorId: text("actor_id").notNull(),
    actorRole: text("actor_role").notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("approvals_request_idx").on(table.projectId, table.requestId),
  ],
);

export const deployments = pgTable(
  "deployments",
  {
    id: text("id").primaryKey(),
    ...tenant,
    featureId: text("feature_id"),
    buildId: text("build_id").notNull(),
    providerDeploymentId: text("provider_deployment_id").notNull(),
    environment: text("environment").notNull(),
    status: text("status").notNull(),
    url: text("url"),
    commitSha: text("commit_sha"),
    deployedAt: timestamp("deployed_at", {
      withTimezone: true,
      mode: "string",
    }),
    ...lifecycle,
  },
  (table) => [
    uniqueIndex("deployment_provider_unique").on(
      table.projectId,
      table.providerDeploymentId,
    ),
  ],
);

export const usageRecords = pgTable(
  "usage_records",
  {
    id: text("id").primaryKey(),
    ...tenant,
    requestId: text("request_id"),
    buildId: text("build_id"),
    attemptId: text("attempt_id"),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    purpose: text("purpose").notNull(),
    usage: jsonb("usage").$type<UsageRecord>().notNull(),
    estimatedCostUsdMicros: bigint("estimated_cost_usd_micros", {
      mode: "number",
    }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("usage_tenant_created_idx").on(table.projectId, table.createdAt),
  ],
);

export const aiInvocations = pgTable(
  "ai_invocations",
  {
    id: text("id").primaryKey(),
    ...tenant,
    requestId: text("request_id"),
    purpose: text("purpose").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    inputHash: text("input_hash").notNull(),
    status: text("status").notNull(),
    persistedBeforeExecution: boolean("persisted_before_execution").notNull(),
    usage: jsonb("usage").$type<UsageRecord>(),
    estimatedCostUsdMicros: bigint("estimated_cost_usd_micros", {
      mode: "number",
    }),
    output: jsonb("output").$type<Record<string, unknown>>(),
    failureCode: text("failure_code"),
    failureMessage: text("failure_message"),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "string" }),
    finishedAt: timestamp("finished_at", {
      withTimezone: true,
      mode: "string",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("ai_invocations_tenant_idx").on(table.projectId, table.createdAt),
  ],
);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: text("id").primaryKey(),
    ...tenant,
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    actorType: text("actor_type").notNull(),
    actorId: text("actor_id"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("audit_tenant_created_idx").on(
      table.organizationId,
      table.projectId,
      table.createdAt,
    ),
  ],
);

export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    id: text("id").primaryKey(),
    ...tenant,
    provider: text("provider").notNull(),
    deliveryId: text("delivery_id").notNull(),
    eventType: text("event_type").notNull(),
    payloadHash: text("payload_hash").notNull(),
    status: text("status").notNull().default("processing"),
    attemptCount: integer("attempt_count").notNull().default(1),
    processingStartedAt: timestamp("processing_started_at", {
      withTimezone: true,
      mode: "string",
    }),
    lastError: text("last_error"),
    processedAt: timestamp("processed_at", {
      withTimezone: true,
      mode: "string",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("webhook_delivery_unique").on(
      table.projectId,
      table.provider,
      table.deliveryId,
    ),
  ],
);
