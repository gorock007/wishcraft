import { timingSafeEqual } from "node:crypto";
import { del } from "@vercel/blob";
import { inArray, lte } from "drizzle-orm";
import { getDb, hasDatabase } from "@/db";
import {
  aiInvocations,
  artifacts,
  buildAttempts,
  buildCommands,
  contextSnapshots,
} from "@/db/schema";
import { apiError } from "@/lib/http";

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || !authorization?.startsWith("Bearer ")) return false;
  const provided = Buffer.from(authorization.slice("Bearer ".length));
  const expected = Buffer.from(secret);
  return (
    provided.length === expected.length && timingSafeEqual(provided, expected)
  );
}

export async function GET(request: Request) {
  try {
    if (!isAuthorized(request)) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    if (!hasDatabase()) {
      return Response.json({
        skipped: true,
        reason: "database_not_configured",
      });
    }

    const db = getDb();
    const now = new Date().toISOString();
    const logCutoff = new Date(Date.now() - 90 * 86_400_000).toISOString();
    const expiredArtifacts = await db
      .select({ id: artifacts.id, storageKey: artifacts.storageKey })
      .from(artifacts)
      .where(lte(artifacts.expiresAt, now))
      .limit(1_000);
    if (expiredArtifacts.length > 0) {
      if (!process.env.BLOB_READ_WRITE_TOKEN) {
        throw new Error(
          "BLOB_READ_WRITE_TOKEN is required for retention cleanup.",
        );
      }
      await del(
        expiredArtifacts.map((artifact) => artifact.storageKey),
        { token: process.env.BLOB_READ_WRITE_TOKEN },
      );
      await db.delete(artifacts).where(
        inArray(
          artifacts.id,
          expiredArtifacts.map((artifact) => artifact.id),
        ),
      );
    }

    const expiredContexts = await db
      .update(contextSnapshots)
      .set({
        route: "[expired]",
        appVersion: "[expired]",
        language: "[expired]",
        plan: "[expired]",
        selectedElement: null,
        attachmentIds: [],
        recentEvents: [],
      })
      .where(lte(contextSnapshots.expiresAt, now))
      .returning({ id: contextSnapshots.id });

    const expiredAttempts = await db
      .select({ id: buildAttempts.id })
      .from(buildAttempts)
      .where(lte(buildAttempts.createdAt, logCutoff))
      .limit(5_000);
    if (expiredAttempts.length > 0) {
      const attemptIds = expiredAttempts.map((attempt) => attempt.id);
      await db
        .delete(buildCommands)
        .where(inArray(buildCommands.attemptId, attemptIds));
      await db
        .update(buildAttempts)
        .set({ output: null, failureMessage: null })
        .where(inArray(buildAttempts.id, attemptIds));
    }
    const expiredAiLogs = await db
      .update(aiInvocations)
      .set({ output: null, failureMessage: null })
      .where(lte(aiInvocations.createdAt, logCutoff))
      .returning({ id: aiInvocations.id });

    return Response.json({
      completedAt: now,
      deletedArtifacts: expiredArtifacts.length,
      expiredContexts: expiredContexts.length,
      expiredBuildLogs: expiredAttempts.length,
      expiredAiLogs: expiredAiLogs.length,
    });
  } catch (error) {
    return apiError(error);
  }
}
