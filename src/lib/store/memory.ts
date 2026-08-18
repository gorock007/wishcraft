import { nanoid } from "nanoid";
import {
  assertTransition,
  classifyWish,
  clarificationQuestions,
  createContractFingerprint,
  redactText,
  sanitizeContext,
  targetFromConversation,
} from "@feedbackbox/core";
import type {
  Approval,
  AuditEvent,
  Build,
  BuildAttempt,
  DashboardSnapshot,
  Feature,
  FeatureEvaluation,
  FeatureEvaluationContext,
  FeatureTarget,
  HostIdentity,
  RequestContextSnapshot,
  RequestCluster,
  RequestContract,
  RequestDetails,
  RequestEvent,
  RequestMessage,
  RequestStatus,
  TenantBoundary,
  WishRequest,
} from "@feedbackbox/core";
import { semanticSimilarity } from "@/lib/clustering";
import type {
  ClaimWebhookInput,
  CreateAttemptInput,
  CreateBuildInput,
  CreateReuseBuildInput,
  CreateRequestResult,
  FeedbackRepository,
  WebhookClaimResult,
  WishAnalysis,
} from "./repository";
import { createSeedState, type SeedState } from "./seed";

const clone = <T>(value: T): T => structuredClone(value);
const now = () => new Date().toISOString();

export class RepositoryAccessError extends Error {
  constructor(message = "The record is outside the active tenant boundary.") {
    super(message);
    this.name = "RepositoryAccessError";
  }
}

export class RepositoryNotFoundError extends Error {
  constructor(message = "The requested record was not found.") {
    super(message);
    this.name = "RepositoryNotFoundError";
  }
}

function sameBoundary(
  record: TenantBoundary,
  boundary: TenantBoundary,
): boolean {
  return (
    record.organizationId === boundary.organizationId &&
    record.projectId === boundary.projectId
  );
}

function titleFromPrompt(prompt: string): string {
  const sentence = redactText(prompt).replace(/\s+/g, " ").trim();
  if (sentence.length <= 62) return sentence.replace(/[.!?]+$/, "");
  return `${sentence.slice(0, 59).trimEnd()}…`;
}

function acceptanceChecksFor(
  prompt: string,
  decision: ReturnType<typeof classifyWish>,
  scope: RequestContract["targetScope"],
): string[] {
  const checks = [
    `The requested behavior works for the confirmed ${scope.kind} scope.`,
    "Users outside the confirmed target retain the standard experience.",
    "Login, billing, scoring, and stored practice results remain unchanged.",
  ];
  if (/study mode|audio|repeat|speed/i.test(prompt)) {
    checks.splice(1, 0, "Mock-exam timing and repeat rules remain unchanged.");
  }
  if (decision.fulfillment === "bug") {
    checks[0] =
      "The reported behavior is reproducible before the fix and passes after it.";
  }
  if (decision.fulfillment === "guidance") {
    return [
      "The requester receives a direct answer using existing product capabilities.",
    ];
  }
  return checks;
}

function buildContract(
  request: WishRequest,
  messages: RequestMessage[],
  version: number,
  analysis?: WishAnalysis,
): RequestContract {
  const conversation = messages
    .filter((message) => message.role === "user")
    .map((message) => message.body)
    .join("\n");
  const decision = classifyWish(conversation, { route: "" });
  const scope = targetFromConversation(
    request.initialPrompt,
    messages,
    request.hostUserId,
    request.hostWorkspaceId,
  );
  const timestamp = now();
  const examples = messages
    .filter((message) => message.role === "user")
    .slice(1)
    .map((message) => message.body)
    .slice(0, 3);
  const contractWithoutFingerprint: Omit<RequestContract, "fingerprint"> = {
    organizationId: request.organizationId,
    projectId: request.projectId,
    id: `contract_${nanoid(12)}`,
    requestId: request.id,
    version,
    problem: analysis?.problem ?? request.initialPrompt,
    desiredBehavior: analysis?.desiredBehavior ?? conversation,
    targetScope: scope,
    examples: analysis?.examples.length
      ? analysis.examples
      : examples.length > 0
        ? examples
        : [`Use the requested behavior on ${request.title.toLowerCase()}.`],
    acceptanceChecks: analysis?.acceptanceChecks.length
      ? analysis.acceptanceChecks
      : acceptanceChecksFor(conversation, decision, scope),
    constraints: [...decision.constraints],
    risk: decision.risk,
    riskReasons: [...decision.riskReasons],
    fulfillment: decision.fulfillment,
    createdAt: timestamp,
  };
  return {
    ...contractWithoutFingerprint,
    fingerprint: createContractFingerprint(contractWithoutFingerprint),
  };
}

function eventLabel(status: RequestStatus): string {
  const labels: Record<RequestStatus, string> = {
    clarifying: "Wish received privately",
    contract_ready: "Request contract ready",
    user_confirmed: "Contract confirmed by requester",
    building: "Safe build started",
    validating: "Patch is being validated",
    preview_ready: "Interactive preview ready",
    user_approved: "Preview approved by requester",
    team_review: "Awaiting engineer review",
    merged: "Draft pull request merged",
    enabled: "Feature targeting enabled",
    verified: "Targeted feature verified",
    closed: "Wish closed",
    revision_requested: "Revision requested",
    failed: "Build attempt failed",
    rejected: "Rejected by policy",
    spec_only: "Protected change captured as a specification",
  };
  return labels[status];
}

export class MemoryFeedbackRepository implements FeedbackRepository {
  private readonly state: SeedState;
  private readonly removedUsers = new Set<string>();
  private readonly removedWorkspaces = new Set<string>();
  private readonly webhookDeliveries = new Map<
    string,
    {
      status: "processing" | "processed" | "failed";
      claimedAt: number;
      attempts: number;
      eventType: string;
      payloadHash: string;
      error?: string;
    }
  >();

  constructor(seed: SeedState = createSeedState()) {
    this.state = clone(seed);
  }

  exportState(): SeedState {
    return clone(this.state);
  }

  private request(boundary: TenantBoundary, requestId: string): WishRequest {
    const request = this.state.requests.find(
      (candidate) => candidate.id === requestId,
    );
    if (!request) throw new RepositoryNotFoundError();
    if (!sameBoundary(request, boundary)) throw new RepositoryAccessError();
    return request;
  }

  private assertRequester(identity: HostIdentity, request: WishRequest): void {
    if (request.hostUserId !== identity.userId) {
      throw new RepositoryAccessError(
        "A requester can only access their own wishes.",
      );
    }
  }

  private pushEvent(
    request: WishRequest,
    status: RequestStatus,
    options: {
      type?: string;
      label?: string;
      detail?: string;
      actorType?: RequestEvent["actorType"];
      actorId?: string;
      idempotencyKey?: string;
    } = {},
  ): void {
    const timestamp = now();
    this.state.events.push({
      organizationId: request.organizationId,
      projectId: request.projectId,
      id: `event_${nanoid(12)}`,
      requestId: request.id,
      type: options.type ?? `request.${status}`,
      status,
      label: options.label ?? eventLabel(status),
      detail: options.detail,
      actorType: options.actorType ?? "system",
      actorId: options.actorId,
      createdAt: timestamp,
      idempotencyKey: options.idempotencyKey,
    });
  }

  private pushAudit(
    boundary: TenantBoundary,
    action: string,
    entityType: string,
    entityId: string,
    metadata: Record<string, unknown>,
    actorType: AuditEvent["actorType"] = "system",
    actorId?: string,
  ): void {
    this.state.audit.push({
      ...boundary,
      id: `audit_${nanoid(12)}`,
      action,
      entityType,
      entityId,
      actorType,
      actorId,
      metadata,
      createdAt: now(),
    });
  }

  async dashboard(boundary: TenantBoundary): Promise<DashboardSnapshot> {
    const requests = this.state.requests.filter((record) =>
      sameBoundary(record, boundary),
    );
    const builds = this.state.builds.filter((record) =>
      sameBoundary(record, boundary),
    );
    const attempts = this.state.attempts.filter((record) =>
      sameBoundary(record, boundary),
    );
    const features = this.state.features.filter((record) =>
      sameBoundary(record, boundary),
    );
    const previewApprovals = this.state.approvals.filter(
      (record) => sameBoundary(record, boundary) && record.stage === "preview",
    );
    const succeededAttempts = attempts.filter(
      (attempt) => attempt.status === "succeeded",
    );
    const mergedFeatureCosts = features
      .filter(
        (feature) =>
          feature.status === "merged" || feature.status === "enabled",
      )
      .map((feature) => {
        const requestIds = new Set(feature.sourceRequestIds);
        return attempts
          .filter((attempt) => requestIds.has(attempt.requestId))
          .reduce((sum, attempt) => sum + (attempt.costUsd ?? 0), 0);
      });
    const previewDurations = builds
      .filter((build) => build.previewUrl)
      .map((build) => {
        const request = requests.find(
          (candidate) => candidate.id === build.requestId,
        );
        if (!request) return 0;
        return (
          (new Date(build.updatedAt).getTime() -
            new Date(request.createdAt).getTime()) /
          3_600_000
        );
      })
      .filter((duration) => duration >= 0)
      .sort((a, b) => a - b);
    const midpoint = Math.floor(previewDurations.length / 2);
    const median =
      previewDurations.length === 0
        ? 0
        : previewDurations.length % 2 === 0
          ? (previewDurations[midpoint - 1]! + previewDurations[midpoint]!) / 2
          : previewDurations[midpoint]!;

    return clone({
      generatedAt: now(),
      requests,
      clusters: this.state.clusters.filter((record) =>
        sameBoundary(record, boundary),
      ),
      features,
      targets: this.state.targets.filter((record) =>
        sameBoundary(record, boundary),
      ),
      builds,
      attempts,
      audit: this.state.audit.filter((record) =>
        sameBoundary(record, boundary),
      ),
      metrics: {
        organicWishes: requests.filter((request) => request.source !== "seed")
          .length,
        confirmedBuildEligible: requests.filter(
          (request) => request.buildEligible && request.currentContractId,
        ).length,
        interactivePreviews: builds.filter((build) => Boolean(build.previewUrl))
          .length,
        mergedTargetedFeatures: features.filter(
          (feature) =>
            (feature.status === "merged" || feature.status === "enabled") &&
            feature.targetIds.length > 0,
        ).length,
        medianHoursToPreview: Number(median.toFixed(1)),
        previewApprovalRate:
          previewApprovals.length === 0
            ? 0
            : previewApprovals.filter(
                (approval) => approval.decision === "approved",
              ).length / previewApprovals.length,
        fallbackUsageRate:
          succeededAttempts.length === 0
            ? 0
            : succeededAttempts.filter(
                (attempt) => attempt.provider === "codex",
              ).length / succeededAttempts.length,
        averageCostPerMergedFeature:
          mergedFeatureCosts.length === 0
            ? 0
            : mergedFeatureCosts.reduce((sum, cost) => sum + cost, 0) /
              mergedFeatureCosts.length,
      },
    });
  }

  async requestDetails(
    boundary: TenantBoundary,
    requestId: string,
    requesterId?: string,
  ): Promise<RequestDetails | null> {
    const request = this.state.requests.find(
      (candidate) => candidate.id === requestId,
    );
    if (!request || !sameBoundary(request, boundary)) return null;
    if (requesterId && request.hostUserId !== requesterId) return null;
    const context = this.state.contexts.find(
      (candidate) => candidate.id === request.contextSnapshotId,
    );
    if (!context) return null;
    const builds = this.state.builds.filter(
      (build) => sameBoundary(build, boundary) && build.requestId === requestId,
    );
    const buildIds = new Set(builds.map((build) => build.id));
    const feature = request.featureId
      ? this.state.features.find(
          (candidate) =>
            candidate.id === request.featureId &&
            sameBoundary(candidate, boundary),
        )
      : undefined;
    return clone({
      request,
      context,
      messages: this.state.messages.filter(
        (message) =>
          sameBoundary(message, boundary) &&
          message.requestId === requestId &&
          (!requesterId || message.visibleToRequester),
      ),
      contracts: this.state.contracts.filter(
        (contract) =>
          sameBoundary(contract, boundary) && contract.requestId === requestId,
      ),
      events: this.state.events.filter(
        (event) =>
          sameBoundary(event, boundary) && event.requestId === requestId,
      ),
      builds,
      attempts: requesterId
        ? []
        : this.state.attempts.filter(
            (attempt) =>
              sameBoundary(attempt, boundary) && buildIds.has(attempt.buildId),
          ),
      approvals: this.state.approvals.filter(
        (approval) =>
          sameBoundary(approval, boundary) && approval.requestId === requestId,
      ),
      feature,
      targets: feature
        ? this.state.targets.filter(
            (target) =>
              sameBoundary(target, boundary) && target.featureId === feature.id,
          )
        : [],
    });
  }

  async createRequest(
    identity: HostIdentity,
    input: Parameters<FeedbackRepository["createRequest"]>[1],
    analysis?: WishAnalysis,
  ): Promise<CreateRequestResult> {
    if (this.removedUsers.has(`${identity.projectId}:${identity.userId}`)) {
      throw new RepositoryAccessError("This host user has been removed.");
    }
    const timestamp = now();
    const requestId = `req_${nanoid(12)}`;
    const contextId = `ctx_${nanoid(12)}`;
    const prompt = redactText(input.prompt);
    const context: RequestContextSnapshot & { id: string } = {
      id: contextId,
      route: input.route,
      appVersion: input.appVersion,
      language: input.language,
      plan: input.plan,
      selectedElement: input.selectedElement,
      attachmentIds: [...input.attachmentIds],
      recentEvents: [...input.recentEvents],
      capturedAt: timestamp,
    };
    const sanitizedContext = sanitizeContext(context);
    const policy = classifyWish(prompt, sanitizedContext);
    const questions = (
      analysis?.followUpQuestions ?? clarificationQuestions(prompt, policy)
    ).slice(0, 3);
    const status: RequestStatus =
      policy.fulfillment === "rejected"
        ? "rejected"
        : policy.fulfillment === "spec_only"
          ? "spec_only"
          : questions.length > 0
            ? "clarifying"
            : "contract_ready";
    const request: WishRequest = {
      organizationId: identity.organizationId,
      projectId: identity.projectId,
      id: requestId,
      source: "widget",
      hostUserId: identity.userId,
      hostWorkspaceId: identity.workspaceId,
      title: analysis?.title ?? titleFromPrompt(prompt),
      initialPrompt: prompt,
      summary: analysis?.summary ?? titleFromPrompt(prompt),
      status,
      fulfillment: policy.fulfillment,
      risk: policy.risk,
      riskReasons: [...policy.riskReasons],
      preference: policy.preference,
      buildEligible: policy.buildEligible,
      currentContractVersion: null,
      contextSnapshotId: contextId,
      createdAt: timestamp,
      updatedAt: timestamp,
      lastActivityAt: timestamp,
      unreadByTeam: true,
    };
    const userMessage: RequestMessage = {
      organizationId: identity.organizationId,
      projectId: identity.projectId,
      id: `msg_${nanoid(12)}`,
      requestId,
      role: "user",
      body: prompt,
      createdAt: timestamp,
      visibleToRequester: true,
    };
    this.state.requests.unshift(request);
    this.state.contexts.push({ ...sanitizedContext, id: contextId });
    this.state.messages.push(userMessage);
    this.pushEvent(request, status, {
      type: "request.created",
      actorType: "requester",
      actorId: identity.userId,
    });

    let contract: RequestContract | undefined;
    if (status === "contract_ready" || status === "spec_only") {
      contract = buildContract(request, [userMessage], 1, analysis);
      this.state.contracts.push(contract);
      request.currentContractId = contract.id;
      request.currentContractVersion = 1;
    }

    const assistantBody =
      status === "rejected"
        ? (policy.rejectionReason ??
          "This wish conflicts with the project safety policy.")
        : status === "spec_only"
          ? "This touches a protected product area. I captured it as an engineering-ready specification; no autonomous build will run."
          : questions.length > 0
            ? questions
                .map((question, index) => `${index + 1}. ${question}`)
                .join("\n")
            : "I converted your wish into a contract. Confirm the scope and acceptance checks when they look right.";
    this.state.messages.push({
      ...identity,
      id: `msg_${nanoid(12)}`,
      requestId,
      role: "assistant",
      body: assistantBody,
      createdAt: now(),
      visibleToRequester: true,
    });
    this.pushAudit(
      identity,
      `policy.${policy.fulfillment}`,
      "request",
      requestId,
      {
        risk: policy.risk,
        reasons: policy.riskReasons,
        policyVersion: "naatiace-v1",
      },
    );
    return clone({ request, contract, followUpQuestions: questions });
  }

  async clusterRequest(
    boundary: TenantBoundary,
    requestId: string,
    text: string,
    _embedding?: number[],
  ): Promise<RequestCluster> {
    const request = this.request(boundary, requestId);
    const candidates = this.state.clusters
      .filter((cluster) => sameBoundary(cluster, boundary))
      .map((cluster) => ({
        cluster,
        score: semanticSimilarity(text, `${cluster.label} ${cluster.summary}`),
      }))
      .sort((left, right) => right.score - left.score);
    const timestamp = now();
    let cluster =
      candidates[0]?.score >= 0.2 ? candidates[0].cluster : undefined;
    if (cluster) {
      cluster.requestIds = [...new Set([...cluster.requestIds, requestId])];
      cluster.updatedAt = timestamp;
    } else {
      cluster = {
        ...boundary,
        id: `cluster_${nanoid(12)}`,
        label: request.title,
        summary: request.summary,
        requestIds: [requestId],
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      this.state.clusters.unshift(cluster);
    }
    request.clusterId = cluster.id;
    request.updatedAt = timestamp;
    this.pushAudit(boundary, "request.clustered", "request", requestId, {
      clusterId: cluster.id,
      method: _embedding ? "embedding" : "lexical_fallback",
    });
    return clone(cluster);
  }

  async appendMessage(
    identity: HostIdentity,
    requestId: string,
    body: string,
    analysis?: WishAnalysis,
  ): Promise<CreateRequestResult> {
    const request = this.request(identity, requestId);
    this.assertRequester(identity, request);
    if (
      !["clarifying", "revision_requested", "contract_ready"].includes(
        request.status,
      )
    ) {
      throw new Error(
        "This wish is no longer accepting clarification messages.",
      );
    }
    const timestamp = now();
    const message: RequestMessage = {
      organizationId: identity.organizationId,
      projectId: identity.projectId,
      id: `msg_${nanoid(12)}`,
      requestId,
      role: "user",
      body: redactText(body),
      createdAt: timestamp,
      visibleToRequester: true,
    };
    this.state.messages.push(message);
    const requestMessages = this.state.messages.filter(
      (candidate) =>
        candidate.requestId === requestId && sameBoundary(candidate, identity),
    );
    const version = (request.currentContractVersion ?? 0) + 1;
    const contract = buildContract(request, requestMessages, version, analysis);
    this.state.contracts.push(contract);
    const policy = classifyWish(
      requestMessages
        .filter((candidate) => candidate.role === "user")
        .map((candidate) => candidate.body)
        .join(" "),
    );
    const nextStatus: RequestStatus =
      policy.fulfillment === "rejected"
        ? "rejected"
        : policy.fulfillment === "spec_only"
          ? "spec_only"
          : "contract_ready";
    if (request.status !== nextStatus)
      assertTransition(request.status, nextStatus);
    Object.assign(request, {
      status: nextStatus,
      fulfillment: policy.fulfillment,
      risk: policy.risk,
      riskReasons: [...policy.riskReasons],
      preference: policy.preference,
      buildEligible: policy.buildEligible,
      currentContractId: contract.id,
      currentContractVersion: version,
      updatedAt: timestamp,
      lastActivityAt: timestamp,
    });
    this.state.messages.push({
      organizationId: identity.organizationId,
      projectId: identity.projectId,
      id: `msg_${nanoid(12)}`,
      requestId,
      role: "assistant",
      body:
        nextStatus === "rejected"
          ? (policy.rejectionReason ??
            "This wish conflicts with the project safety policy.")
          : nextStatus === "spec_only"
            ? "I updated the contract and routed it to specification-only review."
            : "Thanks—your answers are now captured in a new immutable contract version.",
      createdAt: now(),
      visibleToRequester: true,
    });
    this.pushEvent(request, nextStatus, {
      actorType: "requester",
      actorId: identity.userId,
      detail: `Contract version ${version} created`,
    });
    return clone({ request, contract, followUpQuestions: [] });
  }

  async confirmRequest(
    identity: HostIdentity,
    requestId: string,
    contractId: string,
  ): Promise<{ request: WishRequest; shouldStartBuild: boolean }> {
    const request = this.request(identity, requestId);
    this.assertRequester(identity, request);
    if (request.currentContractId !== contractId) {
      throw new Error("Only the current contract version can be confirmed.");
    }
    const index = this.state.contracts.findIndex(
      (contract) =>
        contract.id === contractId && sameBoundary(contract, identity),
    );
    if (index < 0)
      throw new RepositoryNotFoundError("The contract was not found.");
    const timestamp = now();
    this.state.contracts[index] = {
      ...this.state.contracts[index]!,
      confirmedAt: timestamp,
    };
    let nextStatus: RequestStatus;
    if (request.fulfillment === "spec_only") nextStatus = "spec_only";
    else if (request.fulfillment === "guidance") nextStatus = "closed";
    else if (request.buildEligible && request.risk === "medium")
      nextStatus = "team_review";
    else nextStatus = "user_confirmed";
    if (request.status !== nextStatus)
      assertTransition(request.status, nextStatus);
    Object.assign(request, {
      status: nextStatus,
      updatedAt: timestamp,
      lastActivityAt: timestamp,
    });
    this.pushEvent(request, nextStatus, {
      type: "contract.confirmed",
      actorType: "requester",
      actorId: identity.userId,
      detail: `Contract version ${request.currentContractVersion} confirmed`,
    });
    this.pushAudit(
      identity,
      "contract.confirmed",
      "contract",
      contractId,
      { version: request.currentContractVersion },
      "requester",
      identity.userId,
    );
    return clone({
      request,
      shouldStartBuild:
        request.buildEligible &&
        request.risk === "low" &&
        nextStatus === "user_confirmed",
    });
  }

  async previewDecision(
    identity: HostIdentity,
    requestId: string,
    input: Parameters<FeedbackRepository["previewDecision"]>[2],
  ): Promise<WishRequest> {
    const request = this.request(identity, requestId);
    this.assertRequester(identity, request);
    const nextStatus: RequestStatus =
      input.decision === "approve"
        ? "user_approved"
        : input.decision === "revise"
          ? "revision_requested"
          : "rejected";
    assertTransition(request.status, nextStatus);
    const timestamp = now();
    Object.assign(request, {
      status: nextStatus,
      updatedAt: timestamp,
      lastActivityAt: timestamp,
    });
    this.state.approvals.push({
      organizationId: identity.organizationId,
      projectId: identity.projectId,
      id: `approval_${nanoid(12)}`,
      requestId,
      buildId: this.state.builds.find((build) => build.requestId === requestId)
        ?.id,
      stage: "preview",
      decision:
        input.decision === "approve"
          ? "approved"
          : input.decision === "revise"
            ? "changes_requested"
            : "rejected",
      actorId: identity.userId,
      actorRole: "requester",
      note: input.note,
      createdAt: timestamp,
    });
    this.pushEvent(request, nextStatus, {
      actorType: "requester",
      actorId: identity.userId,
      detail: input.note,
    });
    if (input.decision === "approve") {
      assertTransition(request.status, "team_review");
      const reviewTimestamp = now();
      Object.assign(request, {
        status: "team_review" as const,
        updatedAt: reviewTimestamp,
        lastActivityAt: reviewTimestamp,
      });
      this.pushEvent(request, "team_review", {
        type: "review.engineering_requested",
        label: "Awaiting engineer review",
        detail:
          "The requester approved the preview; merge authority remains with the team.",
        actorType: "system",
      });
    }
    return clone(request);
  }

  async transition(
    boundary: TenantBoundary,
    requestId: string,
    status: RequestStatus,
    event: Omit<
      RequestEvent,
      keyof TenantBoundary | "id" | "requestId" | "status" | "createdAt"
    >,
  ): Promise<WishRequest> {
    const request = this.request(boundary, requestId);
    if (
      event.idempotencyKey &&
      this.state.events.some(
        (candidate) =>
          sameBoundary(candidate, boundary) &&
          candidate.requestId === requestId &&
          candidate.idempotencyKey === event.idempotencyKey,
      )
    ) {
      return clone(request);
    }
    if (request.status !== status) assertTransition(request.status, status);
    const timestamp = now();
    Object.assign(request, {
      status,
      updatedAt: timestamp,
      lastActivityAt: timestamp,
    });
    this.pushEvent(request, status, event);
    return clone(request);
  }

  async createBuild(
    input: CreateBuildInput,
  ): Promise<{ build: Build; attempt: BuildAttempt }> {
    const request = this.request(input, input.requestId);
    const requesterRequestIds = new Set(
      this.state.requests
        .filter(
          (candidate) =>
            sameBoundary(candidate, input) &&
            candidate.hostUserId === request.hostUserId &&
            candidate.id !== request.id,
        )
        .map((candidate) => candidate.id),
    );
    if (
      this.state.builds.some(
        (candidate) =>
          sameBoundary(candidate, input) &&
          requesterRequestIds.has(candidate.requestId) &&
          ["queued", "running", "validating"].includes(candidate.status),
      )
    ) {
      throw new Error("The requester already has an active build.");
    }
    if (request.currentContractId !== input.contractId) {
      throw new Error("Builds must use the current immutable contract.");
    }
    if (!["user_confirmed", "team_review", "failed"].includes(request.status)) {
      throw new Error(
        "The request must be confirmed and authorized before a build can start.",
      );
    }
    const timestamp = now();
    const build: Build = {
      organizationId: input.organizationId,
      projectId: input.projectId,
      id: `build_${nanoid(12)}`,
      requestId: input.requestId,
      status: "running",
      baseCommit: input.baseCommit,
      attemptIds: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const attempt: BuildAttempt = {
      organizationId: input.organizationId,
      projectId: input.projectId,
      id: `attempt_${nanoid(12)}`,
      requestId: input.requestId,
      buildId: build.id,
      ordinal: 1,
      provider: input.provider,
      promptVersion: "code-agent-v1",
      contractId: input.contractId,
      baseCommit: input.baseCommit,
      status: "queued",
      budgetUsd: input.budgetUsd,
      sandboxBudgetMinutes: 30,
      persistedBeforeExecution: true,
      createdAt: timestamp,
    };
    build.attemptIds.push(attempt.id);
    this.state.builds.unshift(build);
    this.state.attempts.unshift(attempt);
    await this.transition(input, input.requestId, "building", {
      type: "build.started",
      label: "Safe build started",
      detail: `${input.provider} attempt persisted before execution`,
      actorType: "system",
    });
    return clone({ build, attempt });
  }

  async createReuseBuild(input: CreateReuseBuildInput): Promise<Build> {
    const request = this.request(input, input.requestId);
    if (request.currentContractId !== input.contractId) {
      throw new Error("Feature reuse must use the current immutable contract.");
    }
    if (!["user_confirmed", "team_review"].includes(request.status)) {
      throw new Error(
        "The request must be confirmed and authorized before feature reuse.",
      );
    }
    const feature = this.state.features.find(
      (candidate) =>
        candidate.id === input.featureId && sameBoundary(candidate, input),
    );
    if (!feature) {
      throw new RepositoryNotFoundError("The reusable feature was not found.");
    }
    const timestamp = now();
    const build: Build = {
      organizationId: input.organizationId,
      projectId: input.projectId,
      id: `build_${nanoid(12)}`,
      requestId: input.requestId,
      featureId: input.featureId,
      status: "preview_ready",
      baseCommit: input.baseCommit,
      attemptIds: [],
      previewUrl: input.previewUrl,
      pullRequestUrl: input.pullRequestUrl,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.state.builds.unshift(build);
    this.pushAudit(input, "feature.reused", "feature", input.featureId, {
      requestId: input.requestId,
      buildId: build.id,
      generatedCode: false,
    });
    return clone(build);
  }

  async createAttempt(input: CreateAttemptInput): Promise<BuildAttempt> {
    const request = this.request(input, input.requestId);
    const build = this.state.builds.find(
      (candidate) =>
        candidate.id === input.buildId && sameBoundary(candidate, input),
    );
    if (!build || build.requestId !== request.id) {
      throw new RepositoryNotFoundError("The build was not found.");
    }
    if (input.contractId !== request.currentContractId) {
      throw new Error(
        "Repair and fallback attempts must use the current contract.",
      );
    }
    if (
      this.state.attempts.some(
        (candidate) =>
          candidate.buildId === build.id && candidate.ordinal === input.ordinal,
      )
    ) {
      throw new Error(`Build attempt ordinal ${input.ordinal} already exists.`);
    }
    const timestamp = now();
    const attempt: BuildAttempt = {
      organizationId: input.organizationId,
      projectId: input.projectId,
      id: `attempt_${nanoid(12)}`,
      requestId: input.requestId,
      buildId: input.buildId,
      ordinal: input.ordinal,
      provider: input.provider,
      promptVersion: "code-agent-v1",
      contractId: input.contractId,
      baseCommit: input.baseCommit,
      status: "queued",
      budgetUsd: input.budgetUsd,
      sandboxBudgetMinutes: 30,
      persistedBeforeExecution: true,
      createdAt: timestamp,
    };
    this.state.attempts.unshift(attempt);
    build.attemptIds.push(attempt.id);
    build.updatedAt = timestamp;
    this.pushAudit(
      input,
      input.provider === "codex"
        ? "build.fallback_started"
        : "build.repair_started",
      "build",
      build.id,
      {
        attemptId: attempt.id,
        ordinal: input.ordinal,
        provider: input.provider,
      },
    );
    return clone(attempt);
  }

  async completeAttempt(
    boundary: TenantBoundary,
    attemptId: string,
    attemptUpdate: Partial<BuildAttempt>,
    buildUpdate: Partial<Build>,
  ): Promise<void> {
    const attempt = this.state.attempts.find(
      (candidate) => candidate.id === attemptId,
    );
    if (!attempt)
      throw new RepositoryNotFoundError("The build attempt was not found.");
    if (!sameBoundary(attempt, boundary)) throw new RepositoryAccessError();
    const build = this.state.builds.find(
      (candidate) => candidate.id === attempt.buildId,
    );
    if (!build || !sameBoundary(build, boundary))
      throw new RepositoryAccessError();
    Object.assign(attempt, clone(attemptUpdate));
    Object.assign(build, clone(buildUpdate), { updatedAt: now() });
  }

  async addApproval(approval: Approval): Promise<void> {
    this.request(approval, approval.requestId);
    this.state.approvals.push(clone(approval));
  }

  async upsertFeature(
    feature: Feature,
    targets: FeatureTarget[],
  ): Promise<void> {
    const existingIndex = this.state.features.findIndex(
      (candidate) =>
        candidate.id === feature.id && sameBoundary(candidate, feature),
    );
    if (existingIndex >= 0) this.state.features[existingIndex] = clone(feature);
    else this.state.features.push(clone(feature));
    for (const target of targets) {
      if (!sameBoundary(target, feature) || target.featureId !== feature.id) {
        throw new RepositoryAccessError(
          "Feature targets must share the feature boundary.",
        );
      }
      const targetIndex = this.state.targets.findIndex(
        (candidate) =>
          candidate.id === target.id && sameBoundary(candidate, target),
      );
      if (targetIndex >= 0) this.state.targets[targetIndex] = clone(target);
      else this.state.targets.push(clone(target));
    }
  }

  async linkFeature(
    boundary: TenantBoundary,
    requestId: string,
    featureId: string,
  ): Promise<void> {
    const request = this.request(boundary, requestId);
    const feature = this.state.features.find(
      (candidate) =>
        candidate.id === featureId && sameBoundary(candidate, boundary),
    );
    if (!feature)
      throw new RepositoryNotFoundError("The feature was not found.");
    request.featureId = featureId;
    request.updatedAt = now();
  }

  async evaluateFeature(
    featureKey: string,
    context: FeatureEvaluationContext,
  ): Promise<FeatureEvaluation> {
    const feature = this.state.features.find(
      (candidate) =>
        candidate.key === featureKey && sameBoundary(candidate, context),
    );
    if (
      !feature ||
      feature.status === "killed" ||
      feature.status === "retired"
    ) {
      return {
        enabled: false,
        reason: feature?.status === "killed" ? "kill_switch" : "default_off",
      };
    }
    if (this.removedUsers.has(`${context.projectId}:${context.userId}`)) {
      return { enabled: false, reason: "entity_removed" };
    }
    if (
      context.workspaceId &&
      this.removedWorkspaces.has(`${context.projectId}:${context.workspaceId}`)
    ) {
      return { enabled: false, reason: "entity_removed" };
    }
    const targets = this.state.targets.filter(
      (target) =>
        sameBoundary(target, context) &&
        target.featureId === feature.id &&
        target.enabled,
    );
    if (
      targets.some(
        (target) =>
          target.scope.kind === "user" &&
          target.scope.userId === context.userId,
      )
    ) {
      return { enabled: true, reason: "user_target" };
    }
    if (
      context.workspaceId &&
      targets.some(
        (target) =>
          target.scope.kind === "workspace" &&
          target.scope.workspaceId === context.workspaceId,
      )
    ) {
      return { enabled: true, reason: "workspace_target" };
    }
    if (
      targets.some(
        (target) =>
          target.scope.kind === "cohort" &&
          context.cohorts?.includes(target.scope.cohort),
      )
    ) {
      return { enabled: true, reason: "cohort_target" };
    }
    if (targets.some((target) => target.scope.kind === "core")) {
      return { enabled: true, reason: "core_target" };
    }
    return { enabled: false, reason: "default_off" };
  }

  async removeHostUser(
    boundary: TenantBoundary,
    userId: string,
  ): Promise<void> {
    this.removedUsers.add(`${boundary.projectId}:${userId}`);
    const timestamp = now();
    for (const target of this.state.targets) {
      if (
        sameBoundary(target, boundary) &&
        target.scope.kind === "user" &&
        target.scope.userId === userId
      ) {
        Object.assign(target, {
          enabled: false,
          disabledReason: "Host user removed",
          updatedAt: timestamp,
        });
      }
    }
    this.pushAudit(
      boundary,
      "host_user.removed",
      "host_user",
      userId,
      { targetingDisabled: true },
      "webhook",
      "host",
    );
  }

  async removeHostWorkspace(
    boundary: TenantBoundary,
    workspaceId: string,
  ): Promise<void> {
    this.removedWorkspaces.add(`${boundary.projectId}:${workspaceId}`);
    const timestamp = now();
    for (const target of this.state.targets) {
      if (
        sameBoundary(target, boundary) &&
        target.scope.kind === "workspace" &&
        target.scope.workspaceId === workspaceId
      ) {
        Object.assign(target, {
          enabled: false,
          disabledReason: "Host workspace removed",
          updatedAt: timestamp,
        });
      }
    }
    this.pushAudit(
      boundary,
      "host_workspace.removed",
      "host_workspace",
      workspaceId,
      { targetingDisabled: true },
      "webhook",
      "host",
    );
  }

  async claimWebhook(input: ClaimWebhookInput): Promise<WebhookClaimResult> {
    const key = `${input.organizationId}:${input.projectId}:${input.provider}:${input.deliveryId}`;
    const existing = this.webhookDeliveries.get(key);
    if (existing && existing.payloadHash !== input.payloadHash) {
      throw new Error(
        "A webhook delivery ID was reused with a different payload.",
      );
    }
    if (existing?.status === "processed") return "duplicate";
    const leaseExpired =
      existing?.status === "processing" &&
      existing.claimedAt <= Date.now() - 5 * 60_000;
    if (existing?.status === "processing" && !leaseExpired) {
      return "processing";
    }
    this.webhookDeliveries.set(key, {
      status: "processing",
      claimedAt: Date.now(),
      attempts: (existing?.attempts ?? 0) + 1,
      eventType: input.eventType,
      payloadHash: input.payloadHash,
    });
    return "claimed";
  }

  async completeWebhook(input: ClaimWebhookInput): Promise<void> {
    const key = `${input.organizationId}:${input.projectId}:${input.provider}:${input.deliveryId}`;
    const existing = this.webhookDeliveries.get(key);
    if (!existing) return;
    this.webhookDeliveries.set(key, {
      ...existing,
      status: "processed",
      eventType: input.eventType,
      payloadHash: input.payloadHash,
      error: undefined,
    });
  }

  async failWebhook(input: ClaimWebhookInput, error: string): Promise<void> {
    const key = `${input.organizationId}:${input.projectId}:${input.provider}:${input.deliveryId}`;
    const existing = this.webhookDeliveries.get(key);
    if (!existing) return;
    this.webhookDeliveries.set(key, {
      ...existing,
      status: "failed",
      eventType: input.eventType,
      payloadHash: input.payloadHash,
      error: error.slice(0, 1_500),
    });
  }
}
