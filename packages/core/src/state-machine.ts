import type { RequestStatus } from "./types";

export const requestTransitions: Record<
  RequestStatus,
  readonly RequestStatus[]
> = {
  clarifying: ["contract_ready", "rejected", "spec_only", "closed"],
  contract_ready: [
    "user_confirmed",
    "team_review",
    "clarifying",
    "rejected",
    "spec_only",
    "closed",
  ],
  user_confirmed: ["building", "team_review", "spec_only", "rejected"],
  building: ["validating", "failed", "revision_requested", "spec_only"],
  validating: ["preview_ready", "failed", "revision_requested"],
  preview_ready: ["user_approved", "revision_requested", "rejected"],
  user_approved: ["team_review", "revision_requested"],
  team_review: [
    "building",
    "merged",
    "revision_requested",
    "rejected",
    "spec_only",
  ],
  merged: ["enabled", "failed"],
  enabled: ["verified", "closed", "failed"],
  verified: ["closed", "failed"],
  revision_requested: ["clarifying", "contract_ready", "building", "closed"],
  failed: ["building", "spec_only", "closed"],
  spec_only: ["closed", "contract_ready"],
  rejected: ["closed"],
  closed: [],
};

export class InvalidRequestTransitionError extends Error {
  constructor(from: RequestStatus, to: RequestStatus) {
    super(`Request cannot transition from ${from} to ${to}`);
    this.name = "InvalidRequestTransitionError";
  }
}

export function canTransition(from: RequestStatus, to: RequestStatus): boolean {
  return requestTransitions[from].includes(to);
}

export function assertTransition(from: RequestStatus, to: RequestStatus): void {
  if (!canTransition(from, to)) {
    throw new InvalidRequestTransitionError(from, to);
  }
}
