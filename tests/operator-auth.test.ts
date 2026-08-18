import { describe, expect, it } from "vitest";
import {
  assertOperatorRole,
  OperatorAuthenticationError,
  OperatorAuthorizationError,
  operatorRoleFromClerk,
  type OperatorIdentity,
} from "@/lib/auth/operator";
import { apiError } from "@/lib/http";

const operator = (role: OperatorIdentity["role"]): OperatorIdentity => ({
  organizationId: "org_naatiace",
  projectId: "project_naatiace",
  userId: "operator_test",
  role,
  demo: false,
});

describe("operator authorization", () => {
  it("maps Clerk custom roles and the default member role", () => {
    expect(operatorRoleFromClerk("org:owner")).toBe("owner");
    expect(operatorRoleFromClerk("org:admin")).toBe("admin");
    expect(operatorRoleFromClerk("org:reviewer")).toBe("reviewer");
    expect(operatorRoleFromClerk("org:viewer")).toBe("viewer");
    expect(operatorRoleFromClerk("org:member")).toBe("viewer");
  });

  it("fails closed for absent or unknown Clerk roles", () => {
    expect(() => operatorRoleFromClerk(undefined)).toThrow(
      OperatorAuthorizationError,
    );
    expect(() => operatorRoleFromClerk("org:billing")).toThrow(
      OperatorAuthorizationError,
    );
  });

  it("enforces the ordered project role boundary", () => {
    expect(assertOperatorRole(operator("reviewer"), "viewer").role).toBe(
      "reviewer",
    );
    expect(assertOperatorRole(operator("reviewer"), "reviewer").role).toBe(
      "reviewer",
    );
    expect(() => assertOperatorRole(operator("reviewer"), "admin")).toThrow(
      "admin access or higher",
    );
  });
});

describe("operator API errors", () => {
  it("distinguishes missing authentication from insufficient access", async () => {
    const unauthenticated = apiError(new OperatorAuthenticationError());
    const forbidden = apiError(new OperatorAuthorizationError());

    expect(unauthenticated.status).toBe(401);
    expect(await unauthenticated.json()).toMatchObject({
      error: "operator_authentication_required",
    });
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toMatchObject({ error: "forbidden" });
  });
});
