/** Calls one of the app's routes; throws an Error with a readable message. */
export async function api<T>(
  url: string,
  options: { method?: string; body?: unknown } = {},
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
    });
  } catch {
    throw new Error("You seem to be offline. Check your connection and try again.");
  }
  const body = (await response.json().catch(() => ({}))) as T & {
    error?: string;
  };
  if (!response.ok) {
    // Our routes always answer errors in JSON. A 404 page means the dev server
    // has lost track of the route, which only a restart fixes.
    if (response.status === 404 && !body.error) {
      throw new Error(
        "This part of the app isn't loading. Your work is saved. Restart the app, then refresh this page.",
      );
    }
    throw new Error(body.error ?? "Something went wrong. Please try again.");
  }
  return body;
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
