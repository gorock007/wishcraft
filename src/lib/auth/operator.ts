import "server-only";
import { auth } from "@clerk/nextjs/server";
import type { OperatorRole, TenantBoundary } from "@feedbackbox/core";
import { NAATIACE_BOUNDARY, demoModeEnabled } from "./host";

export interface OperatorIdentity extends TenantBoundary {
  userId: string;
  role: OperatorRole;
  demo: boolean;
}

export class OperatorAuthorizationError extends Error {
  constructor(message = "You are not authorized for this project.") {
    super(message);
    this.name = "OperatorAuthorizationError";
  }
}

const roleRank: Record<OperatorRole, number> = {
  viewer: 0,
  reviewer: 1,
  admin: 2,
  owner: 3,
};

function normalizeRole(value: string | null | undefined): OperatorRole {
  const role = value?.replace(/^org:/, "");
  if (role === "owner" || role === "admin" || role === "reviewer") return role;
  return "viewer";
}

export async function currentOperator(): Promise<OperatorIdentity> {
  if (demoModeEnabled() && !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    return {
      ...NAATIACE_BOUNDARY,
      userId: "operator_maya",
      role: "owner",
      demo: true,
    };
  }
  const session = await auth();
  if (!session.userId || !session.orgId) throw new OperatorAuthorizationError();
  const expectedOrganization = process.env.CLERK_NAATIACE_ORGANIZATION_ID;
  if (expectedOrganization && session.orgId !== expectedOrganization) {
    throw new OperatorAuthorizationError(
      "Select the NaatiAce organization to continue.",
    );
  }
  return {
    ...NAATIACE_BOUNDARY,
    userId: session.userId,
    role: normalizeRole(session.orgRole),
    demo: false,
  };
}

export async function requireOperator(
  minimumRole: OperatorRole = "viewer",
): Promise<OperatorIdentity> {
  const operator = await currentOperator();
  if (roleRank[operator.role] < roleRank[minimumRole]) {
    throw new OperatorAuthorizationError(
      `${minimumRole} access or higher is required for this action.`,
    );
  }
  return operator;
}
