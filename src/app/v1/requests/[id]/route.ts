import { authenticateHostRequest } from "@/lib/auth/host";
import { apiError } from "@/lib/http";
import { repository } from "@/lib/store";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const identity = await authenticateHostRequest(request);
    const { id } = await params;
    const details = await repository.requestDetails(
      identity,
      id,
      identity.userId,
    );
    if (!details) return Response.json({ error: "not_found" }, { status: 404 });
    return Response.json(details);
  } catch (error) {
    return apiError(error);
  }
}
