import { describe, expect, it } from "vitest";
import { processWebhookDelivery } from "@/lib/webhooks";

describe("webhook processing", () => {
  it("releases a failed claim for retry and completes it exactly once", async () => {
    const input = {
      organizationId: "org_naatiace",
      projectId: "project_naatiace",
      provider: "test",
      deliveryId: crypto.randomUUID(),
      eventType: "test.event",
      payload: JSON.stringify({ value: 1 }),
    };
    await expect(
      processWebhookDelivery(input, async () => {
        throw new Error("temporary failure");
      }),
    ).rejects.toThrow("temporary failure");

    await expect(
      processWebhookDelivery(input, async () => "processed"),
    ).resolves.toEqual({ status: "processed", value: "processed" });
    await expect(
      processWebhookDelivery(input, async () => "should not run"),
    ).resolves.toEqual({ status: "duplicate" });
  });
});
