import { describe, expect, it } from "vitest";
import type { HostIdentity } from "@feedbackbox/core";
import {
  MemoryFeedbackRepository,
  RepositoryAccessError,
} from "@/lib/store/memory";

const identity: HostIdentity = {
  organizationId: "org_naatiace",
  projectId: "project_naatiace",
  userId: "learner_test_contracts",
  workspaceId: "workspace_sydney",
  traits: { plan: "paid" },
  nonce: "test-nonce",
};

const completeInput = {
  prompt:
    "Only for my account, when I study at night, I want a warm dark dashboard theme and it succeeds when I can toggle it off.",
  route: "/dashboard",
  appVersion: "test",
  language: "English",
  plan: "paid",
  attachmentIds: [],
  recentEvents: [],
};

describe("tenant-scoped repository", () => {
  it("keeps immutable contract versions and confirms only the current one", async () => {
    const repository = new MemoryFeedbackRepository();
    const created = await repository.createRequest(identity, completeInput);
    expect(created.request.status).toBe("contract_ready");
    expect(created.contract?.version).toBe(1);
    const firstContract = structuredClone(created.contract!);
    const revised = await repository.appendMessage(
      identity,
      created.request.id,
      "Keep the standard theme before 7pm and use WCAG AA contrast.",
    );
    expect(revised.contract?.version).toBe(2);
    const details = await repository.requestDetails(
      identity,
      created.request.id,
      identity.userId,
    );
    expect(details?.contracts).toHaveLength(2);
    expect(details?.contracts[0]).toEqual(firstContract);
    await expect(
      repository.confirmRequest(identity, created.request.id, firstContract.id),
    ).rejects.toThrow("current contract");
    const confirmed = await repository.confirmRequest(
      identity,
      created.request.id,
      revised.contract!.id,
    );
    expect(confirmed.request.status).toBe("user_confirmed");
    expect(confirmed.shouldStartBuild).toBe(true);
  });

  it("returns no cross-tenant or cross-requester details", async () => {
    const repository = new MemoryFeedbackRepository();
    expect(
      await repository.requestDetails(
        { organizationId: "org_other", projectId: "project_other" },
        "req_theme",
      ),
    ).toBeNull();
    expect(
      await repository.requestDetails(
        { organizationId: "org_naatiace", projectId: "project_naatiace" },
        "req_theme",
        "learner_not_ava",
      ),
    ).toBeNull();
    await expect(
      repository.appendMessage(
        { ...identity, userId: "learner_not_ava" },
        "req_theme",
        "Show me this request",
      ),
    ).rejects.toBeInstanceOf(RepositoryAccessError);
  });

  it("persists a build attempt before execution", async () => {
    const repository = new MemoryFeedbackRepository();
    const created = await repository.createRequest(identity, completeInput);
    await repository.confirmRequest(
      identity,
      created.request.id,
      created.contract!.id,
    );
    const { attempt } = await repository.createBuild({
      organizationId: identity.organizationId,
      projectId: identity.projectId,
      requestId: created.request.id,
      contractId: created.contract!.id,
      baseCommit: "abc123",
      provider: "simulator",
      budgetUsd: 10,
    });
    expect(attempt.status).toBe("queued");
    expect(attempt.persistedBeforeExecution).toBe(true);
    expect(attempt.startedAt).toBeUndefined();
  });

  it("reuses an existing feature without creating a code-agent attempt", async () => {
    const repository = new MemoryFeedbackRepository();
    const created = await repository.createRequest(identity, completeInput);
    await repository.confirmRequest(
      identity,
      created.request.id,
      created.contract!.id,
    );
    const build = await repository.createReuseBuild({
      ...identity,
      requestId: created.request.id,
      contractId: created.contract!.id,
      baseCommit: "abc123",
      featureId: "feat_theme",
      previewUrl: "https://preview.example/reused-theme",
    });
    expect(build.featureId).toBe("feat_theme");
    expect(build.attemptIds).toEqual([]);
    expect(build.status).toBe("preview_ready");
    const details = await repository.requestDetails(
      identity,
      created.request.id,
      identity.userId,
    );
    expect(details?.attempts).toEqual([]);
  });

  it("allows only one active build per requester", async () => {
    const repository = new MemoryFeedbackRepository();
    const first = await repository.createRequest(identity, completeInput);
    const second = await repository.createRequest(identity, completeInput);
    await repository.confirmRequest(
      identity,
      first.request.id,
      first.contract!.id,
    );
    await repository.confirmRequest(
      identity,
      second.request.id,
      second.contract!.id,
    );
    await repository.createBuild({
      ...identity,
      requestId: first.request.id,
      contractId: first.contract!.id,
      baseCommit: "abc123",
      provider: "simulator",
      budgetUsd: 10,
    });
    await expect(
      repository.createBuild({
        ...identity,
        requestId: second.request.id,
        contractId: second.contract!.id,
        baseCommit: "abc123",
        provider: "simulator",
        budgetUsd: 10,
      }),
    ).rejects.toThrow("active build");
  });

  it("evaluates default-off targeting and disables removed entities immediately", async () => {
    const repository = new MemoryFeedbackRepository();
    const boundary = {
      organizationId: "org_naatiace",
      projectId: "project_naatiace",
    };
    await expect(
      repository.evaluateFeature("fb_feat_theme", {
        ...boundary,
        userId: "learner_ava",
      }),
    ).resolves.toEqual({ enabled: true, reason: "user_target" });
    await expect(
      repository.evaluateFeature("fb_feat_theme", {
        ...boundary,
        userId: "learner_other",
      }),
    ).resolves.toEqual({ enabled: false, reason: "default_off" });
    await repository.removeHostUser(boundary, "learner_ava");
    await expect(
      repository.evaluateFeature("fb_feat_theme", {
        ...boundary,
        userId: "learner_ava",
      }),
    ).resolves.toEqual({ enabled: false, reason: "entity_removed" });
  });

  it("leases webhook delivery work and permits retries after failure", async () => {
    const repository = new MemoryFeedbackRepository();
    const delivery = {
      organizationId: "org_naatiace",
      projectId: "project_naatiace",
      provider: "github",
      deliveryId: "delivery-1",
      eventType: "pull_request",
      payloadHash: "payload-1",
    };
    await expect(repository.claimWebhook(delivery)).resolves.toBe("claimed");
    await expect(repository.claimWebhook(delivery)).resolves.toBe("processing");
    await repository.failWebhook(delivery, "temporary failure");
    await expect(repository.claimWebhook(delivery)).resolves.toBe("claimed");
    await repository.completeWebhook(delivery);
    await expect(repository.claimWebhook(delivery)).resolves.toBe("duplicate");
    await expect(
      repository.claimWebhook({ ...delivery, payloadHash: "payload-2" }),
    ).rejects.toThrow("different payload");
  });

  it("deduplicates state events by tenant-scoped idempotency key", async () => {
    const repository = new MemoryFeedbackRepository();
    const created = await repository.createRequest(identity, completeInput);
    await repository.confirmRequest(
      identity,
      created.request.id,
      created.contract!.id,
    );
    const event = {
      type: "build.started",
      label: "Build started",
      actorType: "system" as const,
      idempotencyKey: "delivery-1:build",
    };
    await repository.transition(
      identity,
      created.request.id,
      "building",
      event,
    );
    await repository.transition(
      identity,
      created.request.id,
      "building",
      event,
    );
    const details = await repository.requestDetails(
      identity,
      created.request.id,
      identity.userId,
    );
    expect(
      details?.events.filter(
        (candidate) => candidate.idempotencyKey === event.idempotencyKey,
      ),
    ).toHaveLength(1);
  });

  it("records requester approval before handing the preview to engineering", async () => {
    const repository = new MemoryFeedbackRepository();
    const requester: HostIdentity = {
      ...identity,
      userId: "learner_mika",
    };
    const result = await repository.previewDecision(
      requester,
      "req_vocabulary",
      { decision: "approve" },
    );
    expect(result.status).toBe("team_review");
    const details = await repository.requestDetails(
      requester,
      "req_vocabulary",
      requester.userId,
    );
    expect(details?.events.slice(-2).map((event) => event.status)).toEqual([
      "user_approved",
      "team_review",
    ]);
    expect(details?.approvals.at(-1)?.stage).toBe("preview");
  });

  it("maps similar wishes into one reusable cluster", async () => {
    const repository = new MemoryFeedbackRepository();
    const first = await repository.createRequest(identity, completeInput);
    const firstCluster = await repository.clusterRequest(
      identity,
      first.request.id,
      "warm dark dashboard theme for night study",
    );
    expect(firstCluster.id).toBe("cluster_personal_ui");
    const secondIdentity: HostIdentity = {
      ...identity,
      userId: "learner_second",
      nonce: "test-nonce-2",
    };
    const second = await repository.createRequest(
      secondIdentity,
      completeInput,
    );
    const secondCluster = await repository.clusterRequest(
      secondIdentity,
      second.request.id,
      "warm dark dashboard theme for night study",
    );
    expect(secondCluster.id).toBe(firstCluster.id);
    expect(secondCluster.requestIds).toEqual(
      expect.arrayContaining([first.request.id, second.request.id]),
    );
  });
});
