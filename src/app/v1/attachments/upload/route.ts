import { createHash } from "node:crypto";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import type { HostIdentity } from "@feedbackbox/core";
import { authenticateHostRequest, demoModeEnabled } from "@/lib/auth/host";
import { apiError } from "@/lib/http";

function capturePrefix(identity: HostIdentity): string {
  const userKey = createHash("sha256")
    .update(`${identity.projectId}:${identity.userId}`)
    .digest("hex")
    .slice(0, 24);
  return `captures/${identity.projectId}/${userKey}/`;
}

export async function GET(request: Request) {
  try {
    const identity = await authenticateHostRequest(request);
    return Response.json({
      pathname: `${capturePrefix(identity)}${crypto.randomUUID()}.png`,
      expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const identity = await authenticateHostRequest(request);
    if (!process.env.BLOB_READ_WRITE_TOKEN && demoModeEnabled()) {
      return Response.json({
        type: "demo.private-capture",
        attachmentId: `demo_capture_${crypto.randomUUID()}`,
        expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      });
    }
    const body = (await request.json()) as HandleUploadBody;
    const prefix = capturePrefix(identity);
    const result = await handleUpload({
      request,
      body,
      token: process.env.BLOB_READ_WRITE_TOKEN,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith(prefix) || pathname.includes("..")) {
          throw new Error(
            "The capture path is outside the requester’s private prefix.",
          );
        }
        return {
          allowedContentTypes: ["image/png", "image/jpeg"],
          maximumSizeInBytes: 4 * 1024 * 1024,
          validUntil: Date.now() + 5 * 60_000,
          addRandomSuffix: true,
          allowOverwrite: false,
          tokenPayload: JSON.stringify({
            projectId: identity.projectId,
            userId: identity.userId,
            retentionDays: 30,
          }),
        };
      },
      onUploadCompleted: async () => undefined,
    });
    return Response.json(result);
  } catch (error) {
    return apiError(error);
  }
}
