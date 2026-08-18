import { createHmac, timingSafeEqual } from "node:crypto";
import { jwtVerify, SignJWT, type JWTPayload } from "jose";

export interface HostIdentityTokenInput {
  project: string;
  user: string;
  workspace?: string;
  traits?: Record<string, string | number | boolean>;
  nonce: string;
}

export interface HostIdentityTokenClaims extends JWTPayload {
  project: string;
  user: string;
  workspace?: string;
  traits: Record<string, string | number | boolean>;
  nonce: string;
}

export interface HostTokenOptions {
  secret: string;
  audience?: string;
  issuer?: string;
  expiresIn?: string | number;
  allowedTraitKeys?: string[];
}

const DEFAULT_AUDIENCE = "feedbackbox";
const DEFAULT_ISSUER = "feedbackbox-host";

function secretKey(secret: string): Uint8Array {
  if (new TextEncoder().encode(secret).byteLength < 32) {
    throw new Error("Host identity secret must contain at least 32 bytes");
  }
  return new TextEncoder().encode(secret);
}

export async function createHostIdentityToken(
  input: HostIdentityTokenInput,
  options: HostTokenOptions,
): Promise<string> {
  const allowedTraitKeys = new Set(options.allowedTraitKeys ?? []);
  const traits = Object.fromEntries(
    Object.entries(input.traits ?? {})
      .filter(
        ([key]) => allowedTraitKeys.size === 0 || allowedTraitKeys.has(key),
      )
      .slice(0, 20),
  );

  return new SignJWT({
    project: input.project,
    user: input.user,
    workspace: input.workspace,
    traits,
    nonce: input.nonce,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(options.issuer ?? DEFAULT_ISSUER)
    .setAudience(options.audience ?? DEFAULT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(options.expiresIn ?? "5m")
    .sign(secretKey(options.secret));
}

export async function verifyHostIdentityToken(
  token: string,
  options: Omit<HostTokenOptions, "expiresIn">,
): Promise<HostIdentityTokenClaims> {
  const { payload } = await jwtVerify(token, secretKey(options.secret), {
    issuer: options.issuer ?? DEFAULT_ISSUER,
    audience: options.audience ?? DEFAULT_AUDIENCE,
    algorithms: ["HS256"],
    clockTolerance: 5,
  });

  if (
    typeof payload.project !== "string" ||
    typeof payload.user !== "string" ||
    typeof payload.nonce !== "string" ||
    (payload.workspace !== undefined && typeof payload.workspace !== "string")
  ) {
    throw new Error("Host identity token has invalid claims");
  }

  const rawTraits = payload.traits;
  const traits: Record<string, string | number | boolean> = {};
  if (rawTraits && typeof rawTraits === "object" && !Array.isArray(rawTraits)) {
    for (const [key, value] of Object.entries(rawTraits)) {
      if (["string", "number", "boolean"].includes(typeof value)) {
        traits[key] = value as string | number | boolean;
      }
    }
  }

  return {
    ...payload,
    project: payload.project,
    user: payload.user,
    workspace: payload.workspace as string | undefined,
    traits,
    nonce: payload.nonce,
  };
}

export function signWebhookPayload(payload: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(payload).digest("hex")}`;
}

export function verifyWebhookSignature(
  payload: string,
  signature: string | null,
  secret: string,
): boolean {
  if (!signature || !signature.startsWith("sha256=")) return false;
  const expected = Buffer.from(signWebhookPayload(payload, secret));
  const received = Buffer.from(signature);
  return (
    expected.length === received.length && timingSafeEqual(expected, received)
  );
}

export function getBearerToken(request: Request): string | null {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return null;
  return authorization.slice("Bearer ".length).trim() || null;
}
