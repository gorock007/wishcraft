import { z } from "zod";
import { NAATIACE_BOUNDARY } from "@/lib/auth/host";
import { apiError } from "@/lib/http";
import { repository } from "@/lib/store";
import { processWebhookDelivery, requireSignedWebhook } from "@/lib/webhooks";

const payloadSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("user.removed"), id: z.string().min(1) }),
  z.object({ type: z.literal("workspace.removed"), id: z.string().min(1) }),
]);

export async function POST(request: Request) {
  try {
    const payloadText = await request.text();
    requireSignedWebhook(
      payloadText,
      request.headers.get("x-feedbackbox-signature"),
      process.env.HOST_NOTIFICATION_SECRET,
    );
    const deliveryId = request.headers.get("x-feedbackbox-delivery");
    if (!deliveryId) throw new Error("Host delivery ID is required.");
    const result = await processWebhookDelivery(
      {
        ...NAATIACE_BOUNDARY,
        provider: "host",
        deliveryId,
        eventType: "host.entity_removed",
        payload: payloadText,
      },
      async () => {
        const payload = payloadSchema.parse(JSON.parse(payloadText));
        if (payload.type === "user.removed") {
          await repository.removeHostUser(NAATIACE_BOUNDARY, payload.id);
        } else {
          await repository.removeHostWorkspace(NAATIACE_BOUNDARY, payload.id);
        }
        return { accepted: true, targetingDisabled: true };
      },
    );
    if (result.status !== "processed") {
      if (result.status === "duplicate") {
        return Response.json({ accepted: true, duplicate: true });
      }
      return Response.json(
        { accepted: true, processing: true },
        { status: 202 },
      );
    }
    return Response.json(result.value);
  } catch (error) {
    return apiError(error);
  }
}
