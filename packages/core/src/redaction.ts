import type { RecentEvent, RequestContextSnapshot } from "./types";

const ALLOWED_EVENT_NAMES = new Set([
  "practice_started",
  "practice_completed",
  "question_opened",
  "answer_submitted",
  "result_viewed",
  "filter_changed",
  "microphone_test_started",
  "microphone_test_failed",
  "audio_played",
  "route_changed",
]);

const TEXT_REDACTIONS: Array<[RegExp, string]> = [
  [/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email]"],
  [/\b(?:\+?61|0)4\d{8}\b/g, "[phone]"],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+\b/gi, "Bearer [token]"],
  [
    /(session|cookie|authorization|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi,
    "$1=[redacted]",
  ],
  [/\b\d{12,19}\b/g, "[long-number]"],
];

export function redactText(value: string): string {
  return TEXT_REDACTIONS.reduce(
    (redacted, [pattern, replacement]) =>
      redacted.replace(pattern, replacement),
    value,
  );
}

export function sanitizeRecentEvents(events: RecentEvent[]): RecentEvent[] {
  return events
    .filter((event) => ALLOWED_EVENT_NAMES.has(event.name))
    .slice(-20)
    .map((event) => ({
      ...event,
      properties: Object.fromEntries(
        Object.entries(event.properties)
          .filter(
            ([key]) =>
              !/(email|name|token|cookie|transcript|recording|audio)/i.test(
                key,
              ),
          )
          .slice(0, 12)
          .map(([key, value]) => [
            key,
            typeof value === "string" ? redactText(value).slice(0, 240) : value,
          ]),
      ),
    }));
}

export function sanitizeContext(
  context: RequestContextSnapshot,
): RequestContextSnapshot {
  return {
    ...context,
    route: redactText(context.route),
    selectedElement: context.selectedElement
      ? {
          ...context.selectedElement,
          text: context.selectedElement.text
            ? redactText(context.selectedElement.text).slice(0, 500)
            : undefined,
          ariaLabel: context.selectedElement.ariaLabel
            ? redactText(context.selectedElement.ariaLabel).slice(0, 240)
            : undefined,
        }
      : undefined,
    recentEvents: sanitizeRecentEvents(context.recentEvents),
  };
}
