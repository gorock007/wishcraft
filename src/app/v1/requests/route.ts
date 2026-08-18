import { createRequestSchema } from "@feedbackbox/core";
import { analyzeWish } from "@/lib/ai/contracts";
import { createWishEmbedding } from "@/lib/ai/embeddings";
import { recordRequestCaptures } from "@/lib/artifacts";
import { authenticateHostRequest } from "@/lib/auth/host";
import { apiError } from "@/lib/http";
import {
  checkWishLimit,
  getIdempotentRequest,
  setIdempotentRequest,
} from "@/lib/rate-limit";
import { repository } from "@/lib/store";

export async function GET(request: Request) {
  try {
    const identity = await authenticateHostRequest(request);
    const dashboard = await repository.dashboard(identity);
    const wishes = dashboard.requests
      .filter((wish) => wish.hostUserId === identity.userId)
      .sort((left, right) =>
        right.lastActivityAt.localeCompare(left.lastActivityAt),
      );
    return Response.json({ wishes });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const identity = await authenticateHostRequest(request);
    const idempotencyKey = request.headers.get("idempotency-key");
    if (idempotencyKey) {
      const existingId = await getIdempotentRequest(identity, idempotencyKey);
      if (existingId) {
        const existing = await repository.requestDetails(
          identity,
          existingId,
          identity.userId,
        );
        if (existing) return Response.json(existing, { status: 200 });
      }
    }
    const limit = await checkWishLimit(identity);
    if (!limit.allowed) {
      return Response.json(
        {
          error: "daily_limit_reached",
          message: "The NaatiAce pilot allows three private wishes per day.",
          resetAt: new Date(limit.resetAt).toISOString(),
        },
        { status: 429, headers: { "Retry-After": "3600" } },
      );
    }
    const input = createRequestSchema.parse(await request.json());
    const analysis = await analyzeWish(identity, input.prompt, input);
    const result = await repository.createRequest(identity, input, analysis);
    await recordRequestCaptures(
      identity,
      result.request.id,
      input.attachmentIds,
    );
    if (idempotencyKey) {
      await setIdempotentRequest(identity, idempotencyKey, result.request.id);
    }
    const clusteringText = `${analysis.problem} ${analysis.desiredBehavior}`;
    try {
      const embedding = await createWishEmbedding(
        identity,
        result.request.id,
        clusteringText,
      );
      const cluster = await repository.clusterRequest(
        identity,
        result.request.id,
        clusteringText,
        embedding,
      );
      result.request.clusterId = cluster.id;
    } catch {
      // Clustering is recoverable and must never discard an accepted wish.
    }
    return Response.json(
      { ...result, remainingToday: limit.remaining },
      { status: 201 },
    );
  } catch (error) {
    return apiError(error);
  }
}
