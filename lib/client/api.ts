/** An answer the server gave, as opposed to no answer at all. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Longer than any route may run (60 s), so only a dead connection gets here. */
const GIVE_UP_MS = 70_000;
const TOO_SLOW =
  "That took too long, so we stopped waiting. Your saved work is safe. Check your connection and try again.";

/** Calls one of the app's routes; throws an Error with a readable message. */
export async function api<T>(
  url: string,
  options: { method?: string; body?: unknown; keepalive?: boolean } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers:
        options.body === undefined
          ? undefined
          : { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      keepalive: options.keepalive,
      signal: AbortSignal.timeout(GIVE_UP_MS),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") throw new Error(TOO_SLOW);
    throw new Error("You seem to be offline. Check your connection and try again.");
  }
  const body = (await response.json().catch(() => ({}))) as T & {
    error?: string;
  };
  if (!response.ok) {
    // Our routes always answer errors in JSON. A 404 page means the dev server
    // has lost track of the route, which only a restart fixes.
    if (response.status === 404 && !body.error) {
      throw new ApiError(
        "This part of the app isn't loading. Your work is saved. Restart the app, then refresh this page.",
        404,
      );
    }
    // The host stops routes that run too long, with a page instead of JSON.
    if (response.status === 504) throw new ApiError(TOO_SLOW, 504);
    throw new ApiError(body.error ?? "Something went wrong. Please try again.", response.status);
  }
  return body;
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
