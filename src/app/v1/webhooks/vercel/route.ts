import { nanoid } from "nanoid";
import { targetScopesEqual } from "@feedbackbox/core";
import { getDb, hasDatabase } from "@/db";
import { deployments } from "@/db/schema";
import { NAATIACE_BOUNDARY } from "@/lib/auth/host";
import { findFeatureTargetConflict } from "@/lib/feature-reuse";
import { apiError } from "@/lib/http";
import { repository } from "@/lib/store";
import { processWebhookDelivery, requireSignedWebhook } from "@/lib/webhooks";
import {
  lifecycleHookToken,
  previewReadyHook,
  productionDeploymentHook,
} from "@/workflows/wish-lifecycle.hooks";

interface VercelWebhookPayload {
  type?: string;
  id?: string;
  payload?: {
    target?: string | null;
    deployment?: {
      id?: string;
      uid?: string;
      url?: string;
      meta?: Record<string, string>;
      target?: string | null;
    };
  };
}

export async function POST(request: Request) {
  try {
    const payloadText = await request.text();
    requireSignedWebhook(
      payloadText,
      request.headers.get("x-vercel-signature"),
      process.env.VERCEL_WEBHOOK_SECRET,
    );
    const payload = JSON.parse(payloadText) as VercelWebhookPayload;
    const deliveryId = request.headers.get("x-vercel-id") ?? payload.id;
    if (!deliveryId) throw new Error("Vercel delivery ID is required.");
    const result = await processWebhookDelivery(
      {
        ...NAATIACE_BOUNDARY,
        provider: "vercel",
        deliveryId,
        eventType: payload.type ?? "unknown",
        payload: payloadText,
      },
      async () => {
        if (!payload.type?.includes("deployment.succeeded")) {
          return { accepted: true, ignored: true };
        }
        const deployment = payload.payload?.deployment;
        const headCommit = deployment?.meta?.githubCommitSha;
        if (!headCommit) return { accepted: true, ignored: true };
        const snapshot = await repository.dashboard(NAATIACE_BOUNDARY);
        const build = snapshot.builds.find(
          (candidate) => candidate.headCommit === headCommit,
        );
        if (!build) return { accepted: true, ignored: true };
        const details = await repository.requestDetails(
          NAATIACE_BOUNDARY,
          build.requestId,
        );
        if (!details) return { accepted: true, ignored: true };
        const url = deployment?.url
          ? deployment.url.startsWith("http")
            ? deployment.url
            : `https://${deployment.url}`
          : undefined;
        const target = deployment?.target ?? payload.payload?.target;
        const providerDeploymentId =
          deployment?.id ?? deployment?.uid ?? deliveryId;
        if (hasDatabase()) {
          await getDb()
            .insert(deployments)
            .values({
              id: `deployment_${nanoid(12)}`,
              organizationId: NAATIACE_BOUNDARY.organizationId,
              projectId: NAATIACE_BOUNDARY.projectId,
              featureId: build.featureId ?? details.feature?.id,
              buildId: build.id,
              providerDeploymentId,
              environment: target === "production" ? "production" : "preview",
              status: "succeeded",
              url,
              commitSha: headCommit,
              deployedAt: new Date().toISOString(),
            })
            .onConflictDoUpdate({
              target: [deployments.projectId, deployments.providerDeploymentId],
              set: {
                featureId: build.featureId ?? details.feature?.id,
                buildId: build.id,
                environment: target === "production" ? "production" : "preview",
                status: "succeeded",
                url,
                commitSha: headCommit,
                deployedAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
            });
        }
        const latestAttempt = details.attempts.sort(
          (left, right) => right.ordinal - left.ordinal,
        )[0];
        if (
          target !== "production" &&
          details.request.status === "validating" &&
          latestAttempt
        ) {
          await repository.completeAttempt(
            NAATIACE_BOUNDARY,
            latestAttempt.id,
            {},
            { status: "preview_ready", previewUrl: url },
          );
          await repository.transition(
            NAATIACE_BOUNDARY,
            build.requestId,
            "preview_ready",
            {
              type: "vercel.preview_ready",
              label: "Interactive preview ready",
              detail: url,
              actorType: "webhook",
              actorId: "vercel",
              idempotencyKey: `vercel:${deliveryId}`,
            },
          );
          if (details.request.currentContractId) {
            await previewReadyHook
              .resume(
                lifecycleHookToken("preview-ready", {
                  organizationId: NAATIACE_BOUNDARY.organizationId,
                  projectId: NAATIACE_BOUNDARY.projectId,
                  requestId: build.requestId,
                  contractId: details.request.currentContractId,
                }),
                { ready: true, previewUrl: url },
              )
              .catch(() => undefined);
          }
        }
        if (
          target === "production" &&
          details.request.status === "merged" &&
          details.feature
        ) {
          const timestamp = new Date().toISOString();
          const deploymentId = providerDeploymentId;
          details.feature.deploymentId = deploymentId;
          details.feature.updatedAt = timestamp;
          const targets = [];
          for (const item of details.targets) {
            const conflict = await findFeatureTargetConflict(
              NAATIACE_BOUNDARY,
              build.requestId,
              details.feature.id,
              [item.scope],
            );
            targets.push({
              ...item,
              enabled: !conflict,
              disabledReason: conflict
                ? `Conflicts with ${conflict}`
                : undefined,
              updatedAt: timestamp,
            });
          }
          details.feature.status = targets.some((item) => item.enabled)
            ? "enabled"
            : "merged";
          await repository.upsertFeature(details.feature, targets);

          for (const linkedRequestId of details.feature.sourceRequestIds) {
            const linked = await repository.requestDetails(
              NAATIACE_BOUNDARY,
              linkedRequestId,
            );
            const contract = linked?.contracts.find(
              (candidate) => candidate.id === linked.request.currentContractId,
            );
            if (!linked || !contract?.confirmedAt) continue;
            const isOriginal = linkedRequestId === build.requestId;
            const engineeringApproved = linked.approvals.some(
              (approval) =>
                approval.stage === "engineering" &&
                approval.decision === "approved",
            );
            if (!isOriginal && !engineeringApproved) continue;
            const linkedTarget = targets.find((candidate) =>
              targetScopesEqual(candidate.scope, contract.targetScope),
            );
            if (!linkedTarget) continue;
            if (linked.request.status === "team_review") {
              await repository.transition(
                NAATIACE_BOUNDARY,
                linkedRequestId,
                "merged",
                {
                  type: "feature.reuse_deployed",
                  label: "Reusable feature is deployed",
                  detail:
                    "The existing shared implementation is ready for targeting.",
                  actorType: "webhook",
                  actorId: "vercel",
                  idempotencyKey: `vercel:${deliveryId}:merged:${linkedRequestId}`,
                },
              );
            }
            if (linkedTarget.enabled) {
              await repository.transition(
                NAATIACE_BOUNDARY,
                linkedRequestId,
                "enabled",
                {
                  type: "vercel.production_ready",
                  label: "Merged feature enabled for confirmed target",
                  detail: url,
                  actorType: "webhook",
                  actorId: "vercel",
                  idempotencyKey: `vercel:${deliveryId}:enabled:${linkedRequestId}`,
                },
              );
            } else if (linked.request.status === "merged" || !isOriginal) {
              await repository.transition(
                NAATIACE_BOUNDARY,
                linkedRequestId,
                "merged",
                {
                  type: "target.conflict",
                  label: "Deployment succeeded; targeting remains off",
                  detail: linkedTarget.disabledReason,
                  actorType: "webhook",
                  actorId: "vercel",
                  idempotencyKey: `vercel:${deliveryId}:conflict:${linkedRequestId}`,
                },
              );
            }
            if (!linked.request.currentContractId) continue;
            await productionDeploymentHook
              .resume(
                lifecycleHookToken("production-deployment", {
                  organizationId: NAATIACE_BOUNDARY.organizationId,
                  projectId: NAATIACE_BOUNDARY.projectId,
                  requestId: linkedRequestId,
                  contractId: linked.request.currentContractId,
                }),
                {
                  succeeded: linkedTarget.enabled,
                  deploymentId,
                  url,
                },
              )
              .catch(() => undefined);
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
