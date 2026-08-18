import { requireOperator } from "@/lib/auth/operator";
import { apiError } from "@/lib/http";
import { repository } from "@/lib/store";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const operator = await requireOperator("viewer");
    const { id } = await params;
    const details = await repository.requestDetails(operator, id);
    if (!details) return Response.json({ error: "not_found" }, { status: 404 });
    return Response.json(details);
  } catch (error) {
    return apiError(error);
  }
}
