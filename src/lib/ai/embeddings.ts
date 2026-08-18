import "server-only";
import { embed } from "ai";
import type { TenantBoundary } from "@feedbackbox/core";
import {
  completeAIInvocation,
  hashAIInput,
  persistAIInvocation,
} from "./attempts";

const EXPECTED_DIMENSIONS = 1_536;

export async function createWishEmbedding(
  boundary: TenantBoundary,
  requestId: string,
  value: string,
): Promise<number[] | undefined> {
  if (!process.env.AI_GATEWAY_API_KEY && !process.env.VERCEL_OIDC_TOKEN) {
    return undefined;
  }
  const model =
    process.env.FEEDBACKBOX_EMBEDDING_MODEL ?? "openai/text-embedding-3-small";
  const normalized = value.replace(/\s+/g, " ").trim().slice(0, 8_000);
  const invocation = await persistAIInvocation({
    ...boundary,
    requestId,
    purpose: "embedding",
    provider: "vercel-ai-gateway",
    model,
    promptVersion: "wish-embedding-v1",
    inputHash: hashAIInput(normalized),
  });
  const startedAt = new Date().toISOString();
  await completeAIInvocation(invocation.id, {
    status: "running",
    startedAt,
    usage: undefined,
    estimatedCostUsd: undefined,
    output: undefined,
    failureCode: undefined,
    failureMessage: undefined,
    finishedAt: undefined,
  });
  try {
    const result = await embed({
      model,
      value: normalized,
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(20_000),
    });
    if (result.embedding.length !== EXPECTED_DIMENSIONS) {
      throw new Error(
        `Embedding has ${result.embedding.length} dimensions; expected ${EXPECTED_DIMENSIONS}.`,
      );
    }
    await completeAIInvocation(invocation.id, {
      status: "succeeded",
      startedAt,
      finishedAt: new Date().toISOString(),
      usage: { inputTokens: result.usage.tokens, outputTokens: 0 },
      estimatedCostUsd: 0,
      output: { dimensions: result.embedding.length },
      failureCode: undefined,
      failureMessage: undefined,
    });
    return result.embedding;
  } catch (error) {
    await completeAIInvocation(invocation.id, {
      status: "failed",
      startedAt,
      finishedAt: new Date().toISOString(),
      usage: undefined,
      estimatedCostUsd: undefined,
      output: undefined,
      failureCode: "embedding_failed",
      failureMessage:
        error instanceof Error ? error.message : "Unknown embedding error",
    });
    return undefined;
  }
}
