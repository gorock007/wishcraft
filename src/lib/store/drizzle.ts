import "server-only";
import { createHash } from "node:crypto";
import { and, eq, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { cosineDistance } from "drizzle-orm/sql/functions/vector";
import { nanoid } from "nanoid";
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
  RequestMessage,
  RequestStatus,
  TenantBoundary,
  WishRequest,
} from "@feedbackbox/core";
import { getDb } from "@/db";
import {
  approvals,
  auditEvents,
  buildAttempts,
  builds,
  contextSnapshots,
  contractVersions,
  featureTargets,
  features,
  hostUsers,
  hostWorkspaces,
  organizations,
  projects,
  requestClusters,
  requestEvents,
  requestMessages,
  requests,
  usageRecords,
  webhookDeliveries,
} from "@/db/schema";
import { MemoryFeedbackRepository, RepositoryAccessError } from "./memory";
import type {
  ClaimWebhookInput,
  ConfirmRequestResult,
  CreateAttemptInput,
  CreateBuildInput,
  CreateRequestResult,
  FeedbackRepository,
  WebhookClaimResult,
  WishAnalysis,
} from "./repository";
import type { SeedState } from "./seed";

function changed<T extends { id: string }>(before: T[], after: T[]): T[] {
  const previous = new Map(
    before.map((item) => [item.id, JSON.stringify(item)]),
  );
  return after.filter((item) => previous.get(item.id) !== JSON.stringify(item));
}

function hostRecordId(
  prefix: "user" | "workspace",
  boundary: TenantBoundary,
  externalId: string,
): string {
  const digest = createHash("sha256")
    .update(`${boundary.organizationId}:${boundary.projectId}:${externalId}`)
    .digest("hex")
    .slice(0, 24);
  return `${prefix}_${digest}`;
}

function scoped(
  table: { organizationId: AnyPgColumn; projectId: AnyPgColumn },
  boundary: TenantBoundary,
) {
  return and(
    eq(table.organizationId, boundary.organizationId),
    eq(table.projectId, boundary.projectId),
  );
}

export class DrizzleFeedbackRepository implements FeedbackRepository {
  private async ensureBoundary(boundary: TenantBoundary): Promise<void> {
    const db = getDb();
    await db
      .insert(organizations)
      .values({
        id: boundary.organizationId,
        slug: boundary.organizationId.replace(/^org_/, ""),
        name: "NaatiAce",
      })
      .onConflictDoNothing();
    await db
      .insert(projects)
      .values({
        id: boundary.projectId,
        organizationId: boundary.organizationId,
        opaqueKey:
          process.env.FEEDBACKBOX_HOST_PROJECT_KEY ?? "proj_naatiace_demo",
        slug: boundary.projectId.replace(/^project_/, ""),
        name: "NaatiAce Wish",
        hostName: "NaatiAce",
        repository: process.env.GITHUB_REPOSITORY,
        defaultBranch: process.env.GITHUB_DEFAULT_BRANCH ?? "main",
      })
      .onConflictDoNothing();
  }

  private async load(boundary: TenantBoundary): Promise<SeedState> {
    await this.ensureBoundary(boundary);
    const db = getDb();
    const [
      requestRows,
      contextRows,
      messageRows,
      contractRows,
      eventRows,
      clusterRows,
      featureRows,
      targetRows,
      buildRows,
      attemptRows,
      approvalRows,
      auditRows,
    ] = await Promise.all([
      db.select().from(requests).where(scoped(requests, boundary)),
      db
        .select()
        .from(contextSnapshots)
        .where(scoped(contextSnapshots, boundary)),
      db
        .select()
        .from(requestMessages)
        .where(scoped(requestMessages, boundary)),
      db
        .select()
        .from(contractVersions)
        .where(scoped(contractVersions, boundary)),
      db.select().from(requestEvents).where(scoped(requestEvents, boundary)),
      db
        .select()
        .from(requestClusters)
        .where(scoped(requestClusters, boundary)),
      db.select().from(features).where(scoped(features, boundary)),
      db.select().from(featureTargets).where(scoped(featureTargets, boundary)),
      db.select().from(builds).where(scoped(builds, boundary)),
      db.select().from(buildAttempts).where(scoped(buildAttempts, boundary)),
      db.select().from(approvals).where(scoped(approvals, boundary)),
      db.select().from(auditEvents).where(scoped(auditEvents, boundary)),
    ]);
    return {
      requests: requestRows as unknown as WishRequest[],
      contexts: contextRows.map((row) => ({
        id: row.id,
        route: row.route,
        appVersion: row.appVersion,
        language: row.language,
        plan: row.plan,
        selectedElement: row.selectedElement ?? undefined,
        attachmentIds: row.attachmentIds,
        recentEvents: row.recentEvents,
        capturedAt: row.capturedAt,
      })),
      messages: messageRows as unknown as RequestMessage[],
      contracts: contractRows as unknown as RequestContract[],
      events: eventRows as unknown as RequestEvent[],
      clusters: clusterRows.map((row) => ({
        organizationId: row.organizationId,
        projectId: row.projectId,
        id: row.id,
        label: row.label,
        summary: row.summary,
        requestIds: row.requestIds,
        reusableFeatureId: row.reusableFeatureId ?? undefined,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
      features: featureRows as unknown as Feature[],
      targets: targetRows as unknown as FeatureTarget[],
      builds: buildRows as unknown as Build[],
      attempts: attemptRows.map((row) => ({
        organizationId: row.organizationId,
        projectId: row.projectId,
        id: row.id,
        requestId: row.requestId,
        buildId: row.buildId,
        ordinal: row.ordinal,
        provider: row.provider as BuildAttempt["provider"],
        promptVersion: row.promptVersion,
        contractId: row.contractId,
        baseCommit: row.baseCommit,
        status: row.status as BuildAttempt["status"],
        budgetUsd: row.budgetUsdCents / 100,
        sandboxBudgetMinutes: row.sandboxBudgetMinutes,
        persistedBeforeExecution: row.persistedBeforeExecution,
        startedAt: row.startedAt ?? undefined,
        finishedAt: row.finishedAt ?? undefined,
        usage: row.usage ?? undefined,
        costUsd:
          row.costUsdMicros === null || row.costUsdMicros === undefined
            ? undefined
            : row.costUsdMicros / 1_000_000,
        output: row.output ?? undefined,
        failureCode: row.failureCode ?? undefined,
        failureMessage: row.failureMessage ?? undefined,
        createdAt: row.createdAt,
      })),
      approvals: approvalRows as unknown as Approval[],
      audit: auditRows as unknown as SeedState["audit"],
    };
  }

  private async persist(before: SeedState, after: SeedState): Promise<void> {
    const db = getDb();
    const requestByContext = new Map(
      after.requests.map((request) => [request.contextSnapshotId, request]),
    );
    for (const context of changed(before.contexts, after.contexts)) {
      const request = requestByContext.get(context.id);
      if (!request) continue;
      await db
        .insert(contextSnapshots)
        .values({
          id: context.id,
          organizationId: request.organizationId,
          projectId: request.projectId,
          hostUserId: request.hostUserId,
          route: context.route,
          appVersion: context.appVersion,
          language: context.language,
          plan: context.plan,
          selectedElement: context.selectedElement,
          attachmentIds: context.attachmentIds,
          recentEvents: context.recentEvents,
          capturedAt: context.capturedAt,
          expiresAt: new Date(
            new Date(context.capturedAt).getTime() + 30 * 86_400_000,
          ).toISOString(),
        })
        .onConflictDoUpdate({
          target: contextSnapshots.id,
          set: {
            selectedElement: context.selectedElement,
            attachmentIds: context.attachmentIds,
            recentEvents: context.recentEvents,
          },
        });
    }
    for (const request of changed(before.requests, after.requests)) {
      await db
        .insert(requests)
        .values(request)
        .onConflictDoUpdate({
          target: requests.id,
          set: {
            title: request.title,
            summary: request.summary,
            status: request.status,
            fulfillment: request.fulfillment,
            risk: request.risk,
            riskReasons: request.riskReasons,
            preference: request.preference,
            buildEligible: request.buildEligible,
            currentContractVersion: request.currentContractVersion,
            currentContractId: request.currentContractId,
            clusterId: request.clusterId,
            featureId: request.featureId,
            unreadByTeam: request.unreadByTeam,
            lastActivityAt: request.lastActivityAt,
            updatedAt: request.updatedAt,
          },
        });
    }
    for (const message of changed(before.messages, after.messages)) {
      await db.insert(requestMessages).values(message).onConflictDoNothing();
    }
    for (const contract of changed(before.contracts, after.contracts)) {
      await db
        .insert(contractVersions)
        .values(contract)
        .onConflictDoUpdate({
          target: contractVersions.id,
          set: { confirmedAt: contract.confirmedAt },
        });
    }
    for (const event of changed(before.events, after.events)) {
      await db.insert(requestEvents).values(event).onConflictDoNothing();
    }
    for (const cluster of changed(before.clusters, after.clusters)) {
      await db
        .insert(requestClusters)
        .values(cluster)
        .onConflictDoUpdate({
          target: requestClusters.id,
          set: {
            label: cluster.label,
            summary: cluster.summary,
            requestIds: cluster.requestIds,
            reusableFeatureId: cluster.reusableFeatureId,
            updatedAt: cluster.updatedAt,
          },
        });
    }
    for (const feature of changed(before.features, after.features)) {
      await db
        .insert(features)
        .values(feature)
        .onConflictDoUpdate({
          target: features.id,
          set: {
            name: feature.name,
            description: feature.description,
            status: feature.status,
            sourceRequestIds: feature.sourceRequestIds,
            pullRequestUrl: feature.pullRequestUrl,
            deploymentId: feature.deploymentId,
            files: feature.files,
            tests: feature.tests,
            targetIds: feature.targetIds,
            sevenDayActiveUsers: feature.sevenDayActiveUsers,
            updatedAt: feature.updatedAt,
          },
        });
    }
    for (const target of changed(before.targets, after.targets)) {
      await db
        .insert(featureTargets)
        .values(target)
        .onConflictDoUpdate({
          target: featureTargets.id,
          set: {
            scope: target.scope,
            enabled: target.enabled,
            disabledReason: target.disabledReason,
            updatedAt: target.updatedAt,
          },
        });
    }
    for (const build of changed(before.builds, after.builds)) {
      await db
        .insert(builds)
        .values(build)
        .onConflictDoUpdate({
          target: builds.id,
          set: {
            featureId: build.featureId,
            status: build.status,
            headCommit: build.headCommit,
            attemptIds: build.attemptIds,
            patchManifest: build.patchManifest,
            previewUrl: build.previewUrl,
            pullRequestUrl: build.pullRequestUrl,
            pullRequestNumber: build.pullRequestNumber,
            updatedAt: build.updatedAt,
          },
        });
    }
    for (const attempt of changed(before.attempts, after.attempts)) {
      await db
        .insert(buildAttempts)
        .values({
          id: attempt.id,
          organizationId: attempt.organizationId,
          projectId: attempt.projectId,
          requestId: attempt.requestId,
          buildId: attempt.buildId,
          ordinal: attempt.ordinal,
          provider: attempt.provider,
          promptVersion: attempt.promptVersion,
          contractId: attempt.contractId,
          baseCommit: attempt.baseCommit,
          status: attempt.status,
          budgetUsdCents: Math.round(attempt.budgetUsd * 100),
          sandboxBudgetMinutes: attempt.sandboxBudgetMinutes,
          persistedBeforeExecution: attempt.persistedBeforeExecution,
          startedAt: attempt.startedAt,
          finishedAt: attempt.finishedAt,
          usage: attempt.usage,
          costUsdMicros:
            attempt.costUsd === undefined
              ? undefined
              : Math.round(attempt.costUsd * 1_000_000),
          output: attempt.output,
          failureCode: attempt.failureCode,
          failureMessage: attempt.failureMessage,
          createdAt: attempt.createdAt,
        })
        .onConflictDoUpdate({
          target: buildAttempts.id,
          set: {
            status: attempt.status,
            startedAt: attempt.startedAt,
            finishedAt: attempt.finishedAt,
            usage: attempt.usage,
            costUsdMicros:
              attempt.costUsd === undefined
                ? undefined
                : Math.round(attempt.costUsd * 1_000_000),
            output: attempt.output,
            failureCode: attempt.failureCode,
            failureMessage: attempt.failureMessage,
          },
        });
    }
    for (const approval of changed(before.approvals, after.approvals)) {
      await db.insert(approvals).values(approval).onConflictDoNothing();
    }
    for (const audit of changed(before.audit, after.audit)) {
      await db.insert(auditEvents).values(audit).onConflictDoNothing();
    }
  }

  private async acquireMutationLease(
    boundary: TenantBoundary,
  ): Promise<string> {
    await this.ensureBoundary(boundary);
    const leaseId = `lease_${nanoid(12)}`;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const timestamp = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 30_000).toISOString();
      const claimed = await getDb()
        .update(projects)
        .set({
          mutationLeaseId: leaseId,
          mutationLeaseExpiresAt: expiresAt,
          updatedAt: timestamp,
        })
        .where(
          and(
            eq(projects.id, boundary.projectId),
            eq(projects.organizationId, boundary.organizationId),
            or(
              isNull(projects.mutationLeaseId),
              lte(projects.mutationLeaseExpiresAt, timestamp),
            ),
          ),
        )
        .returning({ id: projects.id });
      if (claimed.length === 1) return leaseId;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new RepositoryAccessError(
      "Another tenant update is still being committed. Retry this request.",
    );
  }

  private async releaseMutationLease(
    boundary: TenantBoundary,
    leaseId: string,
  ): Promise<void> {
    await getDb()
      .update(projects)
      .set({
        mutationLeaseId: null,
        mutationLeaseExpiresAt: null,
        updatedAt: new Date().toISOString(),
      })
      .where(
        and(
          eq(projects.id, boundary.projectId),
          eq(projects.organizationId, boundary.organizationId),
          eq(projects.mutationLeaseId, leaseId),
        ),
      );
  }

  private async mutate<T>(
    boundary: TenantBoundary,
    operation: (repository: MemoryFeedbackRepository) => Promise<T>,
  ): Promise<T> {
    const leaseId = await this.acquireMutationLease(boundary);
    try {
      const before = await this.load(boundary);
      const memory = new MemoryFeedbackRepository(before);
      const result = await operation(memory);
      await this.persist(before, memory.exportState());
      return result;
    } finally {
      await this.releaseMutationLease(boundary, leaseId);
    }
  }

  async dashboard(boundary: TenantBoundary): Promise<DashboardSnapshot> {
    return new MemoryFeedbackRepository(await this.load(boundary)).dashboard(
      boundary,
    );
  }

  async requestDetails(
    boundary: TenantBoundary,
    requestId: string,
    requesterId?: string,
  ): Promise<RequestDetails | null> {
    return new MemoryFeedbackRepository(
      await this.load(boundary),
    ).requestDetails(boundary, requestId, requesterId);
  }

  async createRequest(
    identity: HostIdentity,
    input: Parameters<FeedbackRepository["createRequest"]>[1],
    analysis?: WishAnalysis,
  ): Promise<CreateRequestResult> {
    await this.ensureBoundary(identity);
    const db = getDb();
    const [knownUser, knownWorkspace] = await Promise.all([
      db
        .select({ active: hostUsers.active })
        .from(hostUsers)
        .where(
          and(
            scoped(hostUsers, identity),
            eq(hostUsers.externalId, identity.userId),
          ),
        )
        .limit(1),
      identity.workspaceId
        ? db
            .select({ active: hostWorkspaces.active })
            .from(hostWorkspaces)
            .where(
              and(
                scoped(hostWorkspaces, identity),
                eq(hostWorkspaces.externalId, identity.workspaceId),
              ),
            )
            .limit(1)
        : Promise.resolve([]),
    ]);
    if (knownUser[0] && !knownUser[0].active) {
      throw new RepositoryAccessError("This host user has been removed.");
    }
    if (knownWorkspace[0] && !knownWorkspace[0].active) {
      throw new RepositoryAccessError("This host workspace has been removed.");
    }
    if (identity.workspaceId) {
      await db
        .insert(hostWorkspaces)
        .values({
          id: hostRecordId("workspace", identity, identity.workspaceId),
          organizationId: identity.organizationId,
          projectId: identity.projectId,
          externalId: identity.workspaceId,
          active: true,
        })
        .onConflictDoNothing();
    }
    await db
      .insert(hostUsers)
      .values({
        id: hostRecordId("user", identity, identity.userId),
        organizationId: identity.organizationId,
        projectId: identity.projectId,
        externalId: identity.userId,
        workspaceId: identity.workspaceId,
        traits: identity.traits,
        active: true,
      })
      .onConflictDoUpdate({
        target: hostUsers.id,
        set: {
          workspaceId: identity.workspaceId,
          traits: identity.traits,
          updatedAt: new Date().toISOString(),
        },
      });
    return this.mutate(identity, (repository) =>
      repository.createRequest(identity, input, analysis),
    );
  }

  async clusterRequest(
    boundary: TenantBoundary,
    requestId: string,
    text: string,
    embedding?: number[],
  ): Promise<RequestCluster> {
    if (embedding) {
      const db = getDb();
      const distance = cosineDistance(requestClusters.embedding, embedding);
      const [candidate] = await db
        .select({
          id: requestClusters.id,
          label: requestClusters.label,
          summary: requestClusters.summary,
          requestIds: requestClusters.requestIds,
          reusableFeatureId: requestClusters.reusableFeatureId,
          createdAt: requestClusters.createdAt,
          updatedAt: requestClusters.updatedAt,
          distance,
        })
        .from(requestClusters)
        .where(
          and(
            scoped(requestClusters, boundary),
            isNotNull(requestClusters.embedding),
          ),
        )
        .orderBy(distance)
        .limit(1);
      if (candidate && Number(candidate.distance) <= 0.22) {
        const timestamp = new Date().toISOString();
        const requestIds = [...new Set([...candidate.requestIds, requestId])];
        await db
          .update(requestClusters)
          .set({ requestIds, updatedAt: timestamp })
          .where(
            and(
              scoped(requestClusters, boundary),
              eq(requestClusters.id, candidate.id),
            ),
          );
        await db
          .update(requests)
          .set({ clusterId: candidate.id, updatedAt: timestamp })
          .where(and(scoped(requests, boundary), eq(requests.id, requestId)));
        await db.insert(auditEvents).values({
          id: `audit_${nanoid(12)}`,
          ...boundary,
          action: "request.clustered",
          entityType: "request",
          entityId: requestId,
          actorType: "system",
          metadata: {
            clusterId: candidate.id,
            method: "pgvector_cosine",
            distance: Number(candidate.distance),
          },
        });
        return {
          ...boundary,
          id: candidate.id,
          label: candidate.label,
          summary: candidate.summary,
          requestIds,
          reusableFeatureId: candidate.reusableFeatureId ?? undefined,
          createdAt: candidate.createdAt,
          updatedAt: timestamp,
        };
      }
    }
    const cluster = await this.mutate(boundary, (repository) =>
      repository.clusterRequest(boundary, requestId, text, embedding),
    );
    if (embedding) {
      await getDb()
        .update(requestClusters)
        .set({ embedding })
        .where(
          and(
            scoped(requestClusters, boundary),
            eq(requestClusters.id, cluster.id),
          ),
        );
    }
    return cluster;
  }

  appendMessage(
    identity: HostIdentity,
    requestId: string,
    body: string,
    analysis?: WishAnalysis,
  ): Promise<CreateRequestResult> {
    return this.mutate(identity, (repository) =>
      repository.appendMessage(identity, requestId, body, analysis),
    );
  }

  confirmRequest(
    identity: HostIdentity,
    requestId: string,
    contractId: string,
  ): Promise<ConfirmRequestResult> {
    return this.mutate(identity, (repository) =>
      repository.confirmRequest(identity, requestId, contractId),
    );
  }

  previewDecision(
    identity: HostIdentity,
    requestId: string,
    input: Parameters<FeedbackRepository["previewDecision"]>[2],
  ): Promise<WishRequest> {
    return this.mutate(identity, (repository) =>
      repository.previewDecision(identity, requestId, input),
    );
  }

  transition(
    boundary: TenantBoundary,
    requestId: string,
    status: RequestStatus,
    event: Omit<
      RequestEvent,
      keyof TenantBoundary | "id" | "requestId" | "status" | "createdAt"
    >,
  ): Promise<WishRequest> {
    return this.mutate(boundary, (repository) =>
      repository.transition(boundary, requestId, status, event),
    );
  }

  createBuild(
    input: CreateBuildInput,
  ): Promise<{ build: Build; attempt: BuildAttempt }> {
    return this.mutate(input, (repository) => repository.createBuild(input));
  }

  createReuseBuild(
    input: Parameters<FeedbackRepository["createReuseBuild"]>[0],
  ): ReturnType<FeedbackRepository["createReuseBuild"]> {
    return this.mutate(input, (repository) =>
      repository.createReuseBuild(input),
    );
  }

  createAttempt(input: CreateAttemptInput): Promise<BuildAttempt> {
    return this.mutate(input, (repository) => repository.createAttempt(input));
  }

  async completeAttempt(
    boundary: TenantBoundary,
    attemptId: string,
    attempt: Partial<BuildAttempt>,
    build: Partial<Build>,
  ): Promise<void> {
    await this.mutate(boundary, (repository) =>
      repository.completeAttempt(boundary, attemptId, attempt, build),
    );
    if (!attempt.usage) return;
    const [stored] = await getDb()
      .select({
        requestId: buildAttempts.requestId,
        buildId: buildAttempts.buildId,
        provider: buildAttempts.provider,
      })
      .from(buildAttempts)
      .where(
        and(scoped(buildAttempts, boundary), eq(buildAttempts.id, attemptId)),
      )
      .limit(1);
    if (!stored) return;
    const model =
      stored.provider === "claude"
        ? (process.env.FEEDBACKBOX_CLAUDE_MODEL ?? "claude")
        : stored.provider === "codex"
          ? (process.env.FEEDBACKBOX_CODEX_MODEL ?? "codex")
          : "feedbackbox-simulator";
    await getDb()
      .insert(usageRecords)
      .values({
        id: `usage_${attemptId}`,
        ...boundary,
        requestId: stored.requestId,
        buildId: stored.buildId,
        attemptId,
        provider: stored.provider,
        model,
        purpose: "code_generation",
        usage: attempt.usage,
        estimatedCostUsdMicros: Math.round((attempt.costUsd ?? 0) * 1_000_000),
      })
      .onConflictDoUpdate({
        target: usageRecords.id,
        set: {
          usage: attempt.usage,
          estimatedCostUsdMicros: Math.round(
            (attempt.costUsd ?? 0) * 1_000_000,
          ),
        },
      });
  }

  addApproval(approval: Approval): Promise<void> {
    return this.mutate(approval, (repository) =>
      repository.addApproval(approval),
    );
  }

  upsertFeature(feature: Feature, targets: FeatureTarget[]): Promise<void> {
    return this.mutate(feature, (repository) =>
      repository.upsertFeature(feature, targets),
    );
  }

  linkFeature(
    boundary: TenantBoundary,
    requestId: string,
    featureId: string,
  ): Promise<void> {
    return this.mutate(boundary, (repository) =>
      repository.linkFeature(boundary, requestId, featureId),
    );
  }

  async evaluateFeature(
    featureKey: string,
    context: FeatureEvaluationContext,
  ): Promise<FeatureEvaluation> {
    const [user] = await getDb()
      .select({ active: hostUsers.active })
      .from(hostUsers)
      .where(
        and(
          scoped(hostUsers, context),
          eq(hostUsers.externalId, context.userId),
        ),
      )
      .limit(1);
    if (user && !user.active)
      return { enabled: false, reason: "entity_removed" };
    if (context.workspaceId) {
      const [workspace] = await getDb()
        .select({ active: hostWorkspaces.active })
        .from(hostWorkspaces)
        .where(
          and(
            scoped(hostWorkspaces, context),
            eq(hostWorkspaces.externalId, context.workspaceId),
          ),
        )
        .limit(1);
      if (workspace && !workspace.active) {
        return { enabled: false, reason: "entity_removed" };
      }
    }
    return new MemoryFeedbackRepository(
      await this.load(context),
    ).evaluateFeature(featureKey, context);
  }

  async removeHostUser(
    boundary: TenantBoundary,
    userId: string,
  ): Promise<void> {
    await this.mutate(boundary, (repository) =>
      repository.removeHostUser(boundary, userId),
    );
    await getDb()
      .update(hostUsers)
      .set({ active: false, removedAt: new Date().toISOString() })
      .where(
        and(scoped(hostUsers, boundary), eq(hostUsers.externalId, userId)),
      );
  }

  async removeHostWorkspace(
    boundary: TenantBoundary,
    workspaceId: string,
  ): Promise<void> {
    await this.mutate(boundary, (repository) =>
      repository.removeHostWorkspace(boundary, workspaceId),
    );
    await getDb()
      .update(hostWorkspaces)
      .set({ active: false, removedAt: new Date().toISOString() })
      .where(
        and(
          scoped(hostWorkspaces, boundary),
          eq(hostWorkspaces.externalId, workspaceId),
        ),
      );
  }

  async claimWebhook(input: ClaimWebhookInput): Promise<WebhookClaimResult> {
    await this.ensureBoundary(input);
    const timestamp = new Date().toISOString();
    const inserted = await getDb()
      .insert(webhookDeliveries)
      .values({
        id: `webhook_${nanoid(12)}`,
        organizationId: input.organizationId,
        projectId: input.projectId,
        provider: input.provider,
        deliveryId: input.deliveryId,
        eventType: input.eventType,
        payloadHash: input.payloadHash,
        status: "processing",
        attemptCount: 1,
        processingStartedAt: timestamp,
        updatedAt: timestamp,
      })
      .onConflictDoNothing()
      .returning({ id: webhookDeliveries.id });
    if (inserted.length === 1) return "claimed";

    const [existing] = await getDb()
      .select({
        payloadHash: webhookDeliveries.payloadHash,
        status: webhookDeliveries.status,
        processedAt: webhookDeliveries.processedAt,
      })
      .from(webhookDeliveries)
      .where(
        and(
          scoped(webhookDeliveries, input),
          eq(webhookDeliveries.provider, input.provider),
          eq(webhookDeliveries.deliveryId, input.deliveryId),
        ),
      )
      .limit(1);
    if (!existing) return "processing";
    if (existing.payloadHash !== input.payloadHash) {
      throw new Error(
        "A webhook delivery ID was reused with a different payload.",
      );
    }
    if (existing.processedAt || existing.status === "processed") {
      return "duplicate";
    }

    const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
    const reclaimed = await getDb()
      .update(webhookDeliveries)
      .set({
        eventType: input.eventType,
        payloadHash: input.payloadHash,
        status: "processing",
        attemptCount: sql`${webhookDeliveries.attemptCount} + 1`,
        processingStartedAt: timestamp,
        lastError: null,
        updatedAt: timestamp,
      })
      .where(
        and(
          scoped(webhookDeliveries, input),
          eq(webhookDeliveries.provider, input.provider),
          eq(webhookDeliveries.deliveryId, input.deliveryId),
          isNull(webhookDeliveries.processedAt),
          or(
            eq(webhookDeliveries.status, "failed"),
            isNull(webhookDeliveries.processingStartedAt),
            lte(webhookDeliveries.processingStartedAt, staleBefore),
          ),
        ),
      )
      .returning({ id: webhookDeliveries.id });
    return reclaimed.length === 1 ? "claimed" : "processing";
  }

  async completeWebhook(input: ClaimWebhookInput): Promise<void> {
    const timestamp = new Date().toISOString();
    await getDb()
      .update(webhookDeliveries)
      .set({
        status: "processed",
        processedAt: timestamp,
        processingStartedAt: null,
        lastError: null,
        updatedAt: timestamp,
      })
      .where(
        and(
          scoped(webhookDeliveries, input),
          eq(webhookDeliveries.provider, input.provider),
          eq(webhookDeliveries.deliveryId, input.deliveryId),
          eq(webhookDeliveries.payloadHash, input.payloadHash),
          eq(webhookDeliveries.status, "processing"),
        ),
      );
  }

  async failWebhook(input: ClaimWebhookInput, error: string): Promise<void> {
    await getDb()
      .update(webhookDeliveries)
      .set({
        status: "failed",
        processingStartedAt: null,
        lastError: error.slice(0, 1_500),
        updatedAt: new Date().toISOString(),
      })
      .where(
        and(
          scoped(webhookDeliveries, input),
          eq(webhookDeliveries.provider, input.provider),
          eq(webhookDeliveries.deliveryId, input.deliveryId),
          eq(webhookDeliveries.payloadHash, input.payloadHash),
          eq(webhookDeliveries.status, "processing"),
        ),
      );
  }
}
