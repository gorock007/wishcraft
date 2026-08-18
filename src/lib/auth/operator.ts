import "server-only";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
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

export class OperatorAuthenticationError extends Error {
  constructor(message = "Sign in to access the Wishcraft control plane.") {
    super(message);
    this.name = "OperatorAuthenticationError";
  }
}

const roleRank: Record<OperatorRole, number> = {
  viewer: 0,
  reviewer: 1,
  admin: 2,
  owner: 3,
};

export function operatorRoleFromClerk(
  value: string | null | undefined,
): OperatorRole {
  const role = value?.replace(/^org:/, "");
  if (
    role === "owner" ||
    role === "admin" ||
    role === "reviewer" ||
    role === "viewer"
  ) {
    return role;
  }
  if (role === "member") return "viewer";
  throw new OperatorAuthorizationError(
    "Your organization role is not authorized for this project.",
  );
}

export function assertOperatorRole(
  operator: OperatorIdentity,
  minimumRole: OperatorRole,
): OperatorIdentity {
  if (roleRank[operator.role] < roleRank[minimumRole]) {
    throw new OperatorAuthorizationError(
      `${minimumRole} access or higher is required for this action.`,
    );
  }
  return operator;
}

export async function currentOperator(options?: {
  redirectToSignIn?: boolean;
  redirectToOrganizationSelection?: boolean;
}): Promise<OperatorIdentity> {
  if (demoModeEnabled() && !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    return {
      ...NAATIACE_BOUNDARY,
      userId: "operator_maya",
      role: "owner",
      demo: true,
    };
  }
  const session = await auth();
  if (!session.userId) {
    if (options?.redirectToSignIn) {
      return session.redirectToSignIn({ returnBackUrl: "/dashboard" });
    }
    throw new OperatorAuthenticationError();
  }
  if (!session.orgId) {
    if (options?.redirectToOrganizationSelection) {
      redirect("/select-organization");
    }
    throw new OperatorAuthorizationError(
      "Select the NaatiAce organization to continue.",
    );
  }
  const expectedOrganization = process.env.CLERK_NAATIACE_ORGANIZATION_ID;
  if (!expectedOrganization) {
    throw new OperatorAuthorizationError(
      "The NaatiAce Clerk organization is not configured.",
    );
  }
  if (session.orgId !== expectedOrganization) {
    if (options?.redirectToOrganizationSelection) {
      redirect("/select-organization");
    }
    throw new OperatorAuthorizationError(
      "Select the NaatiAce organization to continue.",
    );
  }
  return {
    ...NAATIACE_BOUNDARY,
    userId: session.userId,
    role: operatorRoleFromClerk(session.orgRole),
    demo: false,
  };
}

export async function requireOperator(
  minimumRole: OperatorRole = "viewer",
): Promise<OperatorIdentity> {
  const operator = await currentOperator();
  return assertOperatorRole(operator, minimumRole);
}
