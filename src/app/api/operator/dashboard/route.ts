import { requireOperator } from "@/lib/auth/operator";
import { apiError } from "@/lib/http";
import { repository } from "@/lib/store";

export async function GET() {
  try {
    const operator = await requireOperator("viewer");
    return Response.json({
      operator: {
        userId: operator.userId,
        role: operator.role,
        demo: operator.demo,
      },
      snapshot: await repository.dashboard(operator),
    });
  } catch (error) {
    return apiError(error);
  }
}
