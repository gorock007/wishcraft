import type { TargetScope } from "./types";

export function targetScopesEqual(
  left: TargetScope,
  right: TargetScope,
): boolean {
  if (left.kind !== right.kind) return false;
  if (left.kind === "core" && right.kind === "core") return true;
  if (left.kind === "user" && right.kind === "user") {
    return left.userId === right.userId;
  }
  if (left.kind === "workspace" && right.kind === "workspace") {
    return left.workspaceId === right.workspaceId;
  }
  return (
    left.kind === "cohort" &&
    right.kind === "cohort" &&
    left.cohort === right.cohort
  );
}
