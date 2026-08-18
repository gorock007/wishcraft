import "server-only";
import {
  createHostIdentityToken,
  getBearerToken,
  verifyHostIdentityToken,
} from "@feedbackbox/server";
import type { HostIdentity } from "@feedbackbox/core";

export const NAATIACE_BOUNDARY = {
  organizationId: "org_naatiace",
  projectId: "project_naatiace",
} as const;

const DEMO_SECRET = "feedback-box-local-pilot-secret-change-before-production";
const DEMO_PROJECT_KEY = "proj_naatiace_demo";
const ALLOWED_TRAITS = ["plan", "language", "cohort", "country"];

export class HostAuthenticationError extends Error {
  constructor(message = "A valid host identity token is required.") {
    super(message);
    this.name = "HostAuthenticationError";
  }
}

function isDemoMode(): boolean {
  return process.env.FEEDBACKBOX_DEMO_MODE !== "false";
}

function identitySecret(): string {
  const secret = process.env.HOST_IDENTITY_SECRET;
  if (secret && secret !== "replace-with-at-least-32-random-bytes")
    return secret;
  if (isDemoMode()) return DEMO_SECRET;
  throw new HostAuthenticationError("HOST_IDENTITY_SECRET is not configured.");
}

function opaqueProjectKey(): string {
  return process.env.FEEDBACKBOX_HOST_PROJECT_KEY ?? DEMO_PROJECT_KEY;
}

export async function issueNaatiAceHostToken(input: {
  userId: string;
  workspaceId?: string;
  traits?: Record<string, string | number | boolean>;
}): Promise<string> {
  return createHostIdentityToken(
    {
      project: opaqueProjectKey(),
      user: input.userId,
      workspace: input.workspaceId,
      traits: input.traits,
      nonce: crypto.randomUUID(),
    },
    {
      secret: identitySecret(),
      audience: "feedbackbox",
      issuer: "naatiace-host",
      expiresIn: "5m",
      allowedTraitKeys: ALLOWED_TRAITS,
    },
  );
}

export async function authenticateHostRequest(
  request: Request,
): Promise<HostIdentity> {
  const token = getBearerToken(request);
  if (!token) throw new HostAuthenticationError();
  try {
    const claims = await verifyHostIdentityToken(token, {
      secret: identitySecret(),
      audience: "feedbackbox",
      issuer: "naatiace-host",
    });
    if (claims.project !== opaqueProjectKey()) {
      throw new HostAuthenticationError(
        "The host token belongs to another project.",
      );
    }
    return {
      ...NAATIACE_BOUNDARY,
      userId: claims.user,
      workspaceId: claims.workspace,
      traits: Object.fromEntries(
        Object.entries(claims.traits).filter(([key]) =>
          ALLOWED_TRAITS.includes(key),
        ),
      ),
      nonce: claims.nonce,
    };
  } catch (error) {
    if (error instanceof HostAuthenticationError) throw error;
    throw new HostAuthenticationError(
      "The host identity token is invalid or expired.",
    );
  }
}

export function demoModeEnabled(): boolean {
  return isDemoMode();
}
