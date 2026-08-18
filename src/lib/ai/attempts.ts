import "server-only";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { TenantBoundary, UsageRecord } from "@feedbackbox/core";
import { getDb, hasDatabase } from "@/db";
import { aiInvocations, usageRecords } from "@/db/schema";

export interface AIInvocationRecord extends TenantBoundary {
  id: string;
  requestId?: string;
  purpose: "contract" | "classification" | "clarification" | "embedding";
  provider: string;
  model: string;
  promptVersion: string;
  inputHash: string;
  status: "queued" | "running" | "succeeded" | "failed";
  persistedBeforeExecution: true;
  usage?: UsageRecord;
  estimatedCostUsd?: number;
  output?: Record<string, unknown>;
  failureCode?: string;
  failureMessage?: string;
  startedAt?: string;
  finishedAt?: string;
  createdAt: string;
}

const records = new Map<string, AIInvocationRecord>();

export function hashAIInput(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export async function persistAIInvocation(
  input: Omit<
    AIInvocationRecord,
    "id" | "status" | "persistedBeforeExecution" | "createdAt"
  >,
): Promise<AIInvocationRecord> {
  const record: AIInvocationRecord = {
    ...input,
    id: `ai_${nanoid(12)}`,
    status: "queued",
    persistedBeforeExecution: true,
    createdAt: new Date().toISOString(),
  };
  records.set(record.id, structuredClone(record));
  if (hasDatabase()) {
    await getDb().insert(aiInvocations).values({
      id: record.id,
      organizationId: record.organizationId,
      projectId: record.projectId,
      requestId: record.requestId,
      purpose: record.purpose,
      provider: record.provider,
      model: record.model,
      promptVersion: record.promptVersion,
      inputHash: record.inputHash,
      status: record.status,
      persistedBeforeExecution: true,
    });
  }
  return record;
}

export async function completeAIInvocation(
  id: string,
  update: Pick<
    AIInvocationRecord,
    | "status"
    | "usage"
    | "estimatedCostUsd"
    | "output"
    | "failureCode"
    | "failureMessage"
    | "startedAt"
    | "finishedAt"
  >,
): Promise<void> {
  const current = records.get(id);
  if (!current)
    throw new Error("AI invocation was not persisted before execution.");
  const next = { ...current, ...update };
  records.set(id, structuredClone(next));
  if (hasDatabase()) {
    const db = getDb();
    await db
      .update(aiInvocations)
      .set({
        status: next.status,
        usage: next.usage,
        estimatedCostUsdMicros:
          next.estimatedCostUsd === undefined
            ? undefined
            : Math.round(next.estimatedCostUsd * 1_000_000),
        output: next.output,
        failureCode: next.failureCode,
        failureMessage: next.failureMessage,
        startedAt: next.startedAt,
        finishedAt: next.finishedAt,
      })
      .where(eq(aiInvocations.id, id));
    if (next.usage) {
      await db
        .insert(usageRecords)
        .values({
          id: `usage_${id}`,
          organizationId: next.organizationId,
          projectId: next.projectId,
          requestId: next.requestId,
          provider: next.provider,
          model: next.model,
          purpose: next.purpose,
          usage: next.usage,
          estimatedCostUsdMicros: Math.round(
            (next.estimatedCostUsd ?? 0) * 1_000_000,
          ),
        })
        .onConflictDoUpdate({
          target: usageRecords.id,
          set: {
            usage: next.usage,
            estimatedCostUsdMicros: Math.round(
              (next.estimatedCostUsd ?? 0) * 1_000_000,
            ),
          },
        });
    }
  }
}

export function listAIInvocations(): AIInvocationRecord[] {
  return [...records.values()].map((record) => structuredClone(record));
}
