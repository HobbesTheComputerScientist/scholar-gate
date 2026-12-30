import { generateWithFallback, getGeminiApiKey } from "@/lib/ai/gemini";
import { GroqUnavailableError, getGroqApiKey, groqJson } from "@/lib/ai/groq";

/** Don't leave the student waiting on busy models. */
const MODEL_TIMEOUT_MS = 12_000;
const TOTAL_TIMEOUT_MS = 24_000;

/** "about 5 minutes", "about 2 hours": rounded up, so nobody retries too early. */
export function roughly(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 60) return minutes === 1 ? "about a minute" : `about ${minutes} minutes`;
  const hours = Math.ceil(minutes / 60);
  return hours === 1 ? "about an hour" : `about ${hours} hours`;
}

const LONG_WAIT_MS = 5 * 60_000;

/** What students read when no model can answer: how long, and what still works. */
export function busyMessage(retryAfterMs = 0): string {
  return retryAfterMs > LONG_WAIT_MS
    ? `The free AI has reached its limit for now. Try again in ${roughly(retryAfterMs)}. Your work is saved, and you can still read, write, and search for papers.`
    : `The AI is busy right now. Your work is saved. Try again in ${roughly(retryAfterMs)}.`;
}

/** Shown to students when no model can answer. */
export class AiBusyError extends Error {
  constructor(readonly retryAfterMs = 0) {
    super(busyMessage(retryAfterMs));
    this.name = "AiBusyError";
  }
}

/** JSON from Groq (fast) when configured, otherwise Gemini with a schema. */
export async function jsonCompletion(params: {
  system: string;
  user: string;
  schema: Record<string, unknown>;
  light?: boolean;
  /** Room for the answer. Counts against the per-minute limit, so keep it tight. */
  maxTokens?: number;
}): Promise<unknown> {
  if (getGroqApiKey()) {
    try {
      return await groqJson({
        system: `${params.system}\n\nRespond with a JSON object matching this JSON Schema:\n${JSON.stringify(params.schema)}`,
        user: params.user,
        schema: params.schema,
        maxTokens: params.maxTokens ?? (params.light ? 1800 : 3000),
        light: params.light,
      });
    } catch (error) {
      if (!(error instanceof GroqUnavailableError) || !getGeminiApiKey()) throw error;
    }
  }
  const { response } = await generateWithFallback({
    contents: params.user,
    timeoutMs: MODEL_TIMEOUT_MS,
    totalTimeoutMs: TOTAL_TIMEOUT_MS,
    config: {
      systemInstruction: params.system,
      responseMimeType: "application/json",
      responseJsonSchema: params.schema,
      maxOutputTokens: Math.max(4096, (params.maxTokens ?? 0) * 2),
    },
  });
  const text = (response.text ?? "")
    .trim()
    .replace(/^```(?:json)?\s*|\s*```$/g, "");
  return JSON.parse(text);
}

/** Runs an AI helper; any failure becomes one friendly, retryable error. */
export async function orBusy<T>(label: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    console.warn(
      `[ai] ${label} failed:`,
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    throw new AiBusyError(error instanceof GroqUnavailableError ? error.retryAfterMs : 0);
  }
}
