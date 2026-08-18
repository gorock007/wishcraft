import { nanoid } from "nanoid";
import {
  contractsConflict,
  targetScopesEqual,
  type FeatureTarget,
  type TargetScope,
  type TenantBoundary,
} from "@feedbackbox/core";
import { repository } from "@/lib/store";

function scopesOverlap(left: TargetScope, right: TargetScope): boolean {
  if (left.kind === "core" || right.kind === "core") return true;
  return targetScopesEqual(left, right);
}

export async function findFeatureTargetConflict(
  boundary: TenantBoundary,
  requestId: string,
  featureId: string,
  scopes: TargetScope[],
): Promise<string | null> {
  const [snapshot, details] = await Promise.all([
    repository.dashboard(boundary),
    repository.requestDetails(boundary, requestId),
  ]);
  const contract = details?.contracts.find(
    (candidate) => candidate.id === details.request.currentContractId,
  );
  if (!contract?.confirmedAt) return null;

  for (const other of snapshot.features.filter(
    (candidate) => candidate.id !== featureId && candidate.status === "enabled",
  )) {
    const overlaps = snapshot.targets.some(
      (target) =>
        target.featureId === other.id &&
        target.enabled &&
        scopes.some((scope) => scopesOverlap(scope, target.scope)),
    );
    if (!overlaps) continue;
    const otherRequestId = other.sourceRequestIds[0];
    if (!otherRequestId) continue;
    const otherDetails = await repository.requestDetails(
      boundary,
      otherRequestId,
    );
    const otherContract = otherDetails?.contracts.find(
      (candidate) => candidate.confirmedAt,
    );
    if (otherContract && contractsConflict(contract, otherContract)) {
      return other.name;
    }
  }
  return null;
}

export interface FeatureReuseFinalization {
  status: "enabled" | "waiting_deployment" | "conflict";
  featureId: string;
  conflict?: string;
}

export async function finalizeFeatureReuse(
  boundary: TenantBoundary,
  requestId: string,
): Promise<FeatureReuseFinalization> {
  const details = await repository.requestDetails(boundary, requestId);
  const feature = details?.feature;
  const contract = details?.contracts.find(
    (candidate) => candidate.id === details.request.currentContractId,
  );
  const reuseBuild = details?.builds.find(
    (candidate) =>
      candidate.featureId === feature?.id && candidate.attemptIds.length === 0,
  );
  if (!details || !feature || !contract?.confirmedAt || !reuseBuild) {
    throw new Error("A linked reusable feature and contract are required.");
  }
  if (details.request.status !== "team_review") {
    throw new Error("Feature targeting requires completed engineering review.");
  }

  const timestamp = new Date().toISOString();
  const existingTarget = details.targets.find((candidate) =>
    targetScopesEqual(candidate.scope, contract.targetScope),
  );
  const target: FeatureTarget =
    existingTarget ??
    ({
      ...boundary,
      id: `target_${nanoid(12)}`,
      featureId: feature.id,
      scope: contract.targetScope,
      enabled: false,
      disabledReason: "Waiting for the reusable feature deployment",
      createdAt: timestamp,
      updatedAt: timestamp,
    } satisfies FeatureTarget);
  feature.targetIds = [...new Set([...feature.targetIds, target.id])];
  feature.updatedAt = timestamp;

  if (feature.status !== "enabled" || !feature.deploymentId) {
    await repository.upsertFeature(feature, [target]);
    return { status: "waiting_deployment", featureId: feature.id };
  }

  const conflict = await findFeatureTargetConflict(
    boundary,
    requestId,
    feature.id,
    [target.scope],
  );
  if (conflict) {
    target.enabled = false;
    target.disabledReason = `Conflicts with ${conflict}`;
    target.updatedAt = timestamp;
    await repository.upsertFeature(feature, [target]);
    await repository.transition(boundary, requestId, "merged", {
      type: "target.conflict",
      label: "Reusable feature linked; targeting remains off",
      detail: `Resolve the conflict with ${conflict}.`,
      actorType: "system",
    });
    return { status: "conflict", featureId: feature.id, conflict };
  }

  target.enabled = true;
  target.disabledReason = undefined;
  target.updatedAt = timestamp;
  await repository.upsertFeature(feature, [target]);
  await repository.transition(boundary, requestId, "merged", {
    type: "feature.reuse_approved",
    label: "Reusable feature approved",
    detail: "No duplicate pull request or production change was required.",
    actorType: "system",
  });
  await repository.transition(boundary, requestId, "enabled", {
    type: "target.enabled",
    label: "Reusable feature enabled for the confirmed target",
    detail: feature.key,
    actorType: "system",
  });
  return { status: "enabled", featureId: feature.id };
}
