import "server-only";
import { nanoid } from "nanoid";
import type { TenantBoundary } from "@feedbackbox/core";
import { getDb, hasDatabase } from "@/db";
import { artifacts } from "@/db/schema";

function contentType(storageKey: string): string {
  if (/\.jpe?g$/i.test(storageKey)) return "image/jpeg";
  return "image/png";
}

export async function recordRequestCaptures(
  boundary: TenantBoundary,
  requestId: string,
  storageKeys: string[],
): Promise<void> {
  if (!hasDatabase() || storageKeys.length === 0) return;
  const expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
  await getDb()
    .insert(artifacts)
    .values(
      [...new Set(storageKeys)].map((storageKey) => ({
        id: `artifact_${nanoid(12)}`,
        ...boundary,
        requestId,
        kind: "screenshot",
        storageKey,
        private: true,
        contentType: contentType(storageKey),
        sizeBytes: 0,
        expiresAt,
      })),
    )
    .onConflictDoNothing();
}
