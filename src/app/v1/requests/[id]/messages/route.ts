import { requestMessageSchema } from "@feedbackbox/core";
import { analyzeWish } from "@/lib/ai/contracts";
import { authenticateHostRequest } from "@/lib/auth/host";
import { apiError } from "@/lib/http";
import { repository } from "@/lib/store";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const identity = await authenticateHostRequest(request);
    const { id } = await params;
    const { message } = requestMessageSchema.parse(await request.json());
    const details = await repository.requestDetails(
      identity,
      id,
      identity.userId,
    );
    if (!details) return Response.json({ error: "not_found" }, { status: 404 });
    const conversation = [
      ...details.messages
        .filter((item) => item.role === "user")
        .map((item) => item.body),
      message,
    ].join("\n");
    const analysis = await analyzeWish(identity, conversation, details.context);
    const result = await repository.appendMessage(
      identity,
      id,
      message,
      analysis,
    );
    return Response.json(result);
  } catch (error) {
    return apiError(error);
  }
}
