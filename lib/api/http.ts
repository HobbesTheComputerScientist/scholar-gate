import { ZodError } from "zod";

import { AiBusyError } from "@/lib/ai/json";
import { RateLimitError } from "@/lib/api/limit";
import { AuthRequiredError } from "@/lib/auth/session";
import { DatabaseUnavailableError } from "@/lib/db/repo";
import { PaperSearchError } from "@/lib/papers/openalex";

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export function handleApiError(error: unknown) {
  if (error instanceof AuthRequiredError) {
    return jsonError("Your session ended. Sign in again to continue.", 401);
  }
  if (error instanceof AiBusyError) {
    return Response.json(
      { error: error.message },
      {
        status: 503,
        headers: { "Retry-After": String(Math.max(60, Math.ceil(error.retryAfterMs / 1000))) },
      },
    );
  }
  if (error instanceof DatabaseUnavailableError || error instanceof PaperSearchError) {
    return jsonError(error.message, 503);
  }
  if (error instanceof RateLimitError) {
    return jsonError(error.message, 429);
  }
  if (error instanceof ZodError) {
    return jsonError(error.issues[0]?.message ?? "Invalid input.", 400);
  }
  if (error instanceof Error && error.message === "Project not found.") {
    return jsonError(error.message, 404);
  }
  if (error instanceof Error) {
    return jsonError(error.message, 400);
  }
  return jsonError("Unexpected error.", 500);
}
