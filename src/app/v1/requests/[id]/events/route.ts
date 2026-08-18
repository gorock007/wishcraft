import { authenticateHostRequest } from "@/lib/auth/host";
import { apiError } from "@/lib/http";
import { repository } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const identity = await authenticateHostRequest(request);
    const { id } = await params;
    const initial = await repository.requestDetails(
      identity,
      id,
      identity.userId,
    );
    if (!initial) return Response.json({ error: "not_found" }, { status: 404 });
    const url = new URL(request.url);
    const after =
      request.headers.get("last-event-id") ?? url.searchParams.get("after");
    const encoder = new TextEncoder();
    let cursor = after;
    let closed = false;
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const emit = async () => {
          if (closed) return;
          const details = await repository.requestDetails(
            identity,
            id,
            identity.userId,
          );
          if (!details) {
            controller.close();
            closed = true;
            return;
          }
          const startIndex = cursor
            ? details.events.findIndex((event) => event.id === cursor) + 1
            : 0;
          for (const event of details.events.slice(Math.max(0, startIndex))) {
            controller.enqueue(
              encoder.encode(
                `id: ${event.id}\nevent: status\ndata: ${JSON.stringify(event)}\n\n`,
              ),
            );
            cursor = event.id;
          }
        };
        await emit();
        const interval = setInterval(() => void emit(), 1_500);
        const timeout = setTimeout(() => {
          clearInterval(interval);
          if (!closed) controller.close();
          closed = true;
        }, 25_000);
        request.signal.addEventListener("abort", () => {
          clearInterval(interval);
          clearTimeout(timeout);
          closed = true;
        });
      },
      cancel() {
        closed = true;
      },
    });
    return new Response(stream, {
      headers: {
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "Content-Type": "text/event-stream",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
