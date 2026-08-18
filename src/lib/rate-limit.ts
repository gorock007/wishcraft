import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import type { HostIdentity } from "@feedbackbox/core";

export interface LimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

const memoryDaily = new Map<string, { count: number; resetAt: number }>();
const memoryIdempotency = new Map<
  string,
  { requestId: string; expiresAt: number }
>();

let remoteLimiter: Ratelimit | undefined;
let remoteRedis: Redis | undefined;

function redis(): Redis | undefined {
  if (
    !process.env.UPSTASH_REDIS_REST_URL ||
    !process.env.UPSTASH_REDIS_REST_TOKEN
  ) {
    return undefined;
  }
  remoteRedis ??= new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
  });
  return remoteRedis;
}

function limiter(): Ratelimit | undefined {
  const client = redis();
  if (!client) return undefined;
  remoteLimiter ??= new Ratelimit({
    redis: client,
    limiter: Ratelimit.fixedWindow(3, "1 d"),
    prefix: "feedbackbox:wishes",
    analytics: true,
  });
  return remoteLimiter;
}

function userKey(identity: HostIdentity): string {
  return `${identity.organizationId}:${identity.projectId}:${identity.userId}`;
}

export async function checkWishLimit(
  identity: HostIdentity,
): Promise<LimitResult> {
  const remote = limiter();
  if (remote) {
    const result = await remote.limit(userKey(identity));
    return {
      allowed: result.success,
      remaining: result.remaining,
      resetAt: result.reset,
    };
  }
  const key = userKey(identity);
  const currentTime = Date.now();
  const endOfDay = new Date();
  endOfDay.setUTCHours(24, 0, 0, 0);
  const existing = memoryDaily.get(key);
  const entry =
    !existing || existing.resetAt <= currentTime
      ? { count: 0, resetAt: endOfDay.getTime() }
      : existing;
  entry.count += 1;
  memoryDaily.set(key, entry);
  return {
    allowed: entry.count <= 3,
    remaining: Math.max(0, 3 - entry.count),
    resetAt: entry.resetAt,
  };
}

export async function getIdempotentRequest(
  identity: HostIdentity,
  idempotencyKey: string,
): Promise<string | null> {
  const key = `${userKey(identity)}:${idempotencyKey}`;
  const client = redis();
  if (client) return client.get<string>(`feedbackbox:idempotency:${key}`);
  const entry = memoryIdempotency.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    memoryIdempotency.delete(key);
    return null;
  }
  return entry.requestId;
}

export async function setIdempotentRequest(
  identity: HostIdentity,
  idempotencyKey: string,
  requestId: string,
): Promise<void> {
  const key = `${userKey(identity)}:${idempotencyKey}`;
  const client = redis();
  if (client) {
    await client.set(`feedbackbox:idempotency:${key}`, requestId, {
      ex: 86_400,
    });
    return;
  }
  memoryIdempotency.set(key, { requestId, expiresAt: Date.now() + 86_400_000 });
}
