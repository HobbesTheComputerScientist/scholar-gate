import { generateWithFallback } from "@/lib/ai/gemini";
import { GroqUnavailableError, getGroqApiKey, groqJson } from "@/lib/ai/groq";

/** Don't leave the student waiting on busy models. */
const MODEL_TIMEOUT_MS = 12_000;
const TOTAL_TIMEOUT_MS = 24_000;

/** Shown to students when no model can answer. */
export class AiBusyError extends Error {
  constructor() {
    super("The AI is busy right now. Wait a minute, then try again.");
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
      if (!(error instanceof GroqUnavailableError)) throw error;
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
    throw new AiBusyError();
  }
}
