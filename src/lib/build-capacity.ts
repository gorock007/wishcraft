import "server-only";
import type { TenantBoundary } from "@feedbackbox/core";
import { repository } from "@/lib/store";

const ACTIVE_BUILD_STATUSES = new Set(["queued", "running", "validating"]);

export async function assertRequesterBuildCapacity(
  boundary: TenantBoundary,
  userId: string,
  excludingRequestId?: string,
): Promise<void> {
  const snapshot = await repository.dashboard(boundary);
  const requestIds = new Set(
    snapshot.requests
      .filter(
        (request) =>
          request.hostUserId === userId && request.id !== excludingRequestId,
      )
      .map((request) => request.id),
  );
  const active = snapshot.builds.some(
    (build) =>
      requestIds.has(build.requestId) &&
      ACTIVE_BUILD_STATUSES.has(build.status),
  );
  if (active) {
    throw new Error(
      "This requester already has an active build. Try again after it reaches preview or closes.",
    );
  }
}
