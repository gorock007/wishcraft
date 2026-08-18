import { ZodError } from "zod";
import { HostAuthenticationError } from "@/lib/auth/host";
import {
  OperatorAuthenticationError,
  OperatorAuthorizationError,
} from "@/lib/auth/operator";
import { RepositoryAccessError, RepositoryNotFoundError } from "@/lib/store";

export function apiError(error: unknown): Response {
  if (error instanceof ZodError) {
    return Response.json(
      {
        error: "invalid_request",
        message: "The request body is invalid.",
        issues: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }
  if (error instanceof HostAuthenticationError) {
    return Response.json(
      { error: "host_authentication_failed", message: error.message },
      { status: 401 },
    );
  }
  if (error instanceof OperatorAuthenticationError) {
    return Response.json(
      { error: "operator_authentication_required", message: error.message },
      { status: 401 },
    );
  }
  if (
    error instanceof OperatorAuthorizationError ||
    error instanceof RepositoryAccessError
  ) {
    return Response.json(
      { error: "forbidden", message: error.message },
      { status: 403 },
    );
  }
  if (error instanceof RepositoryNotFoundError) {
    return Response.json(
      { error: "not_found", message: error.message },
      { status: 404 },
    );
  }
  return Response.json(
    {
      error: "request_failed",
      message:
        error instanceof Error
          ? error.message
          : "The request could not be completed.",
    },
    { status: 409 },
  );
}
