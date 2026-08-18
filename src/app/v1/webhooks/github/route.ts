import { NAATIACE_BOUNDARY } from "@/lib/auth/host";
import { apiError } from "@/lib/http";
import { repository } from "@/lib/store";
import { processWebhookDelivery, requireSignedWebhook } from "@/lib/webhooks";
import {
  githubMergeHook,
  lifecycleHookToken,
} from "@/workflows/wish-lifecycle.hooks";

interface GitHubPullRequestPayload {
  action?: string;
  pull_request?: {
    html_url?: string;
    merged?: boolean;
    merge_commit_sha?: string | null;
  };
  check_suite?: {
    conclusion?: string | null;
    head_sha?: string;
  };
}

export async function POST(request: Request) {
  try {
    const payloadText = await request.text();
    requireSignedWebhook(
      payloadText,
      request.headers.get("x-hub-signature-256"),
      process.env.GITHUB_WEBHOOK_SECRET,
    );
    const deliveryId = request.headers.get("x-github-delivery");
    const event = request.headers.get("x-github-event") ?? "unknown";
    if (!deliveryId) throw new Error("GitHub delivery ID is required.");
    const result = await processWebhookDelivery(
      {
        ...NAATIACE_BOUNDARY,
        provider: "github",
        deliveryId,
        eventType: event,
        payload: payloadText,
      },
      async () => {
        const payload = JSON.parse(payloadText) as GitHubPullRequestPayload;
        const snapshot = await repository.dashboard(NAATIACE_BOUNDARY);
        if (
          event === "pull_request" &&
          payload.action === "closed" &&
          payload.pull_request?.merged &&
          payload.pull_request.html_url
        ) {
          const build = snapshot.builds.find(
            (candidate) =>
              candidate.pullRequestUrl === payload.pull_request?.html_url,
          );
          if (build) {
            const attempts = snapshot.attempts.filter(
              (attempt) => attempt.buildId === build.id,
            );
            const latestAttempt = attempts.sort(
              (left, right) => right.ordinal - left.ordinal,
            )[0];
            if (latestAttempt) {
              await repository.completeAttempt(
                NAATIACE_BOUNDARY,
                latestAttempt.id,
                {},
                {
                  status: "accepted",
                  headCommit:
                    payload.pull_request.merge_commit_sha ?? build.headCommit,
                },
              );
            }
            const details = await repository.requestDetails(
              NAATIACE_BOUNDARY,
              build.requestId,
            );
            if (details?.feature) {
              details.feature.status = "merged";
              details.feature.pullRequestUrl = build.pullRequestUrl;
              details.feature.updatedAt = new Date().toISOString();
              await repository.upsertFeature(details.feature, details.targets);
            }
            if (details?.request.status === "team_review") {
              await repository.transition(
                NAATIACE_BOUNDARY,
                build.requestId,
                "merged",
                {
                  type: "github.pull_request_merged",
                  label: "Pull request merged by an authorized engineer",
                  detail: payload.pull_request.html_url,
                  actorType: "webhook",
                  actorId: "github",
                  idempotencyKey: `github:${deliveryId}`,
                },
              );
            }
            if (details?.request.currentContractId) {
              await githubMergeHook
                .resume(
                  lifecycleHookToken("github-merge", {
                    organizationId: NAATIACE_BOUNDARY.organizationId,
                    projectId: NAATIACE_BOUNDARY.projectId,
                    requestId: build.requestId,
                    contractId: details.request.currentContractId,
                  }),
                  {
                    merged: true,
                    headCommit:
                      payload.pull_request.merge_commit_sha ??
                      build.headCommit ??
                      undefined,
                  },
                )
                .catch(() => undefined);
            }
          }
        }
        if (
          event === "check_suite" &&
          payload.check_suite?.conclusion === "failure"
        ) {
          const build = snapshot.builds.find(
            (candidate) =>
              candidate.headCommit === payload.check_suite?.head_sha,
          );
          if (build) {
            const details = await repository.requestDetails(
              NAATIACE_BOUNDARY,
              build.requestId,
            );
            if (
              details &&
              ["merged", "enabled", "verified"].includes(details.request.status)
            ) {
              await repository.transition(
                NAATIACE_BOUNDARY,
                build.requestId,
                "failed",
                {
                  type: "repair.proposed",
                  label: "CI regression needs a team-approved repair",
                  detail: "No production code was modified automatically.",
                  actorType: "webhook",
                  actorId: "github",
                  idempotencyKey: `github:${deliveryId}`,
                },
              );
            }
          }
        }
        return { accepted: true };
      },
    );
    if (result.status !== "processed") {
      if (result.status === "duplicate") {
        return Response.json({ accepted: true, duplicate: true });
      }
      return Response.json(
        { accepted: true, processing: true },
        { status: 202 },
      );
    }
    return Response.json(result.value);
  } catch (error) {
    return apiError(error);
  }
}
