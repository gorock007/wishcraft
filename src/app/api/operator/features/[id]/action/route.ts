import { nanoid } from "nanoid";
import { z } from "zod";
import { contractsConflict, type FeatureTarget } from "@feedbackbox/core";
import { requireOperator } from "@/lib/auth/operator";
import { apiError } from "@/lib/http";
import { repository } from "@/lib/store";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("kill") }),
  z.object({ action: z.literal("restore") }),
  z.object({ action: z.literal("enable_target"), targetId: z.string() }),
  z.object({ action: z.literal("disable_target"), targetId: z.string() }),
  z.object({ action: z.literal("promote_core") }),
]);

function scopesOverlap(
  left: FeatureTarget["scope"],
  right: FeatureTarget["scope"],
): boolean {
  if (left.kind === "core" || right.kind === "core") return true;
  if (left.kind !== right.kind) return false;
  if (left.kind === "user" && right.kind === "user")
    return left.userId === right.userId;
  if (left.kind === "workspace" && right.kind === "workspace") {
    return left.workspaceId === right.workspaceId;
  }
  return (
    left.kind === "cohort" &&
    right.kind === "cohort" &&
    left.cohort === right.cohort
  );
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const operator = await requireOperator("admin");
    const { id } = await params;
    const action = actionSchema.parse(await request.json());
    const snapshot = await repository.dashboard(operator);
    const feature = snapshot.features.find((candidate) => candidate.id === id);
    if (!feature) return Response.json({ error: "not_found" }, { status: 404 });
    const timestamp = new Date().toISOString();
    let targets = snapshot.targets.filter(
      (target) => target.featureId === feature.id,
    );
    if (action.action === "kill") {
      feature.status = "killed";
      targets = targets.map((target) => ({
        ...target,
        enabled: false,
        disabledReason: "Feature kill switch active",
        updatedAt: timestamp,
      }));
    } else if (action.action === "restore") {
      feature.status = feature.deploymentId ? "merged" : "draft";
      targets = targets.map((target) => ({
        ...target,
        enabled: false,
        disabledReason: "Restored safely; explicit targeting approval required",
        updatedAt: timestamp,
      }));
    } else if (action.action === "promote_core") {
      if (!targets.some((target) => target.scope.kind === "core")) {
        const target: FeatureTarget = {
          organizationId: operator.organizationId,
          projectId: operator.projectId,
          id: `target_${nanoid(12)}`,
          featureId: feature.id,
          scope: { kind: "core" },
          enabled: false,
          disabledReason:
            "Core promotion needs deployment and targeting approval",
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        targets.push(target);
        feature.targetIds.push(target.id);
      }
    } else {
      const target = targets.find(
        (candidate) => candidate.id === action.targetId,
      );
      if (!target) throw new Error("The feature target was not found.");
      if (action.action === "enable_target") {
        if (
          !feature.deploymentId ||
          !["merged", "enabled"].includes(feature.status)
        ) {
          throw new Error(
            "Targeting stays off until merge and production deployment succeed.",
          );
        }
        for (const candidate of snapshot.features.filter(
          (item) => item.id !== feature.id && item.status === "enabled",
        )) {
          const otherTargets = snapshot.targets.filter(
            (item) => item.featureId === candidate.id && item.enabled,
          );
          if (
            !otherTargets.some((item) =>
              scopesOverlap(item.scope, target.scope),
            )
          )
            continue;
          const leftRequestId = feature.sourceRequestIds[0];
          const rightRequestId = candidate.sourceRequestIds[0];
          if (!leftRequestId || !rightRequestId) continue;
          const [left, right] = await Promise.all([
            repository.requestDetails(operator, leftRequestId),
            repository.requestDetails(operator, rightRequestId),
          ]);
          const leftContract = left?.contracts.find((item) => item.confirmedAt);
          const rightContract = right?.contracts.find(
            (item) => item.confirmedAt,
          );
          if (
            leftContract &&
            rightContract &&
            contractsConflict(leftContract, rightContract)
          ) {
            throw new Error(
              `Targeting conflicts with ${candidate.name}. Resolve it before enabling.`,
            );
          }
        }
        target.enabled = true;
        target.disabledReason = undefined;
        feature.status = "enabled";
      } else {
        target.enabled = false;
        target.disabledReason = "Disabled by operator";
      }
      target.updatedAt = timestamp;
    }
    feature.updatedAt = timestamp;
    await repository.upsertFeature(feature, targets);
    return Response.json({ feature, targets });
  } catch (error) {
    return apiError(error);
  }
}
