import { createHash } from "node:crypto";
import { verifyWebhookSignature } from "@feedbackbox/server";
import type { TenantBoundary } from "@feedbackbox/core";
import { logEvent } from "@/lib/logging";
import { repository } from "@/lib/store";
import type { ClaimWebhookInput } from "@/lib/store/repository";

export function requireSignedWebhook(
  payload: string,
  signature: string | null,
  secret: string | undefined,
): void {
  if (!secret) throw new Error("Webhook signing secret is not configured.");
  const normalized =
    signature && !signature.startsWith("sha256=")
      ? `sha256=${signature}`
      : signature;
  if (!verifyWebhookSignature(payload, normalized, secret)) {
    throw new Error("Webhook signature verification failed.");
  }
}

export type WebhookDeliveryResult<T> =
  { status: "processed"; value: T } | { status: "duplicate" | "processing" };

export async function processWebhookDelivery<T>(
  input: TenantBoundary & {
    provider: string;
    deliveryId: string;
    eventType: string;
    payload: string;
  },
  handler: () => Promise<T>,
): Promise<WebhookDeliveryResult<T>> {
  const claim: ClaimWebhookInput = {
    organizationId: input.organizationId,
    projectId: input.projectId,
    provider: input.provider,
    deliveryId: input.deliveryId,
    eventType: input.eventType,
    payloadHash: createHash("sha256").update(input.payload).digest("hex"),
  };
  const status = await repository.claimWebhook(claim);
  if (status !== "claimed") {
    logEvent("info", `webhook.${status}`, {
      provider: input.provider,
      deliveryId: input.deliveryId,
      eventType: input.eventType,
    });
    return { status };
  }

  logEvent("info", "webhook.claimed", {
    provider: input.provider,
    deliveryId: input.deliveryId,
    eventType: input.eventType,
  });

  try {
    const value = await handler();
    await repository.completeWebhook(claim);
    logEvent("info", "webhook.processed", {
      provider: input.provider,
      deliveryId: input.deliveryId,
      eventType: input.eventType,
    });
    return { status: "processed", value };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    await repository.failWebhook(claim, message).catch(() => undefined);
    logEvent("error", "webhook.failed", {
      provider: input.provider,
      deliveryId: input.deliveryId,
      eventType: input.eventType,
      message,
    });
    throw error;
  }
}
