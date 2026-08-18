type LogLevel = "info" | "warn" | "error";

type LogValue = string | number | boolean | null | undefined;

export function logEvent(
  level: LogLevel,
  event: string,
  context: Record<string, LogValue> = {},
): void {
  const entry = Object.fromEntries(
    Object.entries({
      timestamp: new Date().toISOString(),
      event,
      ...context,
    }).filter(([, value]) => value !== undefined),
  );
  console[level](JSON.stringify(entry));
}

export function requestCorrelationId(request: Request): string {
  const provided = request.headers.get("x-request-id");
  if (provided && /^[a-zA-Z0-9._:-]{1,128}$/.test(provided)) return provided;
  return crypto.randomUUID();
}
