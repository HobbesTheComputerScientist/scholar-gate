import { ApiError } from "@/lib/client/api";
import type { ProposedPatch } from "@/lib/db/types";

export type ChatEvent = {
  type: "text" | "patch" | "profile" | "notice" | "error" | "done";
  delta?: string;
  patch?: ProposedPatch;
  message?: string;
  fields?: string[];
};

/** Silence this long means the connection is dead, even if nothing said so. */
const QUIET_MS = 45_000;

function orQuiet<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const quiet = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The coach went quiet.")), QUIET_MS);
  });
  return Promise.race([work, quiet]).finally(() => clearTimeout(timer));
}

/**
 * Sends a message and calls `onEvent` for each part of the coach's reply.
 * Throws an ApiError if the server said no, or any other error if the
 * connection broke, in which case the server may still be answering.
 */
export async function streamChat(
  projectId: string,
  message: string,
  onEvent: (event: ChatEvent) => void,
): Promise<void> {
  const response = await orQuiet(fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectId, message }),
  }));
  if (!response.ok || !response.body) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(body.error ?? "The coach couldn't answer.", response.status);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  while (true) {
    const { done, value } = await orQuiet(reader.read());
    if (done) {
      if (!finished) throw new Error("The connection dropped.");
      return;
    }
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() ?? "";
    for (const chunk of chunks) {
      const line = chunk.split("\n").find((entry) => entry.startsWith("data: "));
      if (!line) continue;
      const event = JSON.parse(line.slice(6)) as ChatEvent;
      if (event.type === "done" || event.type === "error") finished = true;
      onEvent(event);
    }
  }
}

type Saved = { id: string; role: string; content: string };

/** The coach's answer to this message has been saved on the server. */
export function isAnswered(saved: Saved[], message: string, seen: Saved[]): boolean {
  const last = saved.at(-1);
  return (
    last?.role === "assistant" &&
    !seen.some((row) => row.id === last.id) &&
    saved.at(-2)?.role === "user" &&
    saved.at(-2)?.content.trim() === message.trim()
  );
}
