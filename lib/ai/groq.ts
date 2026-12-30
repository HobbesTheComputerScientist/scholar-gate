import type { FunctionDeclaration } from "@google/genai";

/**
 * Groq (OpenAI-compatible) client: the fast primary provider when
 * GROQ_API_KEY is set. Server-only.
 * Docs: https://console.groq.com/docs/api-reference
 */

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

/** Each model has its own free-tier limits, so more models = more headroom. */
export const DEFAULT_GROQ_MODELS = [
  "openai/gpt-oss-120b",
  "qwen/qwen3.8-27b",
  "openai/gpt-oss-20b",
];
/** Good enough for short rewrites; saves the big model for teaching. */
const LIGHT_MODEL = "openai/gpt-oss-20b";

/** Loses the thread after using a tool, so in chat it is the last resort. */
const WEAK_IN_CHAT = "qwen/qwen3.8-27b";

const FIRST_TOKEN_TIMEOUT_MS = 12_000;
/** If every model is briefly rate limited, waiting this long beats giving up. */
const MAX_WAIT_MS = 12_000;
const UNHEALTHY_FOR_MS = 2 * 60_000;

const globalForGroq = globalThis as typeof globalThis & {
  __researchCoachGroqUnhealthy?: Map<string, number>;
  __researchCoachGroqLimited?: Map<string, number>;
};

/** Models over a rate limit, which (unlike other failures) has a known end. */
function limitedUntil(): Map<string, number> {
  globalForGroq.__researchCoachGroqLimited ??= new Map();
  return globalForGroq.__researchCoachGroqLimited;
}

function unhealthy(): Map<string, number> {
  globalForGroq.__researchCoachGroqUnhealthy ??= new Map();
  return globalForGroq.__researchCoachGroqUnhealthy;
}

export function getGroqApiKey(): string | undefined {
  const key = process.env.GROQ_API_KEY?.trim();
  return key ? key : undefined;
}

/** GROQ_MODEL (comma-separated allowed) first, then defaults; sick ones last. */
export function groqModelChain(): string[] {
  const configured = (process.env.GROQ_MODEL ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  const ordered = [...new Set([...configured, ...DEFAULT_GROQ_MODELS])];
  const now = Date.now();
  return [
    ...ordered.filter((m) => (unhealthy().get(m) ?? 0) < now),
    ...ordered.filter((m) => (unhealthy().get(m) ?? 0) >= now),
  ];
}

/** Reads Groq's "try again in 1.53s", "14m24s", or "2h3m0.5s"; null if absent. */
export function retryAfterMs(message: string): number | null {
  const found = /try again in ((?:[\d.]+(?:ms|h|m|s))+)/i.exec(message);
  if (!found) return null;
  const unit = { h: 3_600_000, m: 60_000, s: 1000, ms: 1 } as const;
  return [...found[1].toLowerCase().matchAll(/([\d.]+)(ms|h|m|s)/g)].reduce(
    (total, [, amount, name]) => total + Number(amount) * unit[name as keyof typeof unit],
    0,
  );
}

/** Skip a failing model for a while: as long as Groq says, for its limits. */
function markUnhealthy(model: string, error?: unknown) {
  const text = error instanceof Error ? error.message : "";
  const limited = /\b429\b/.test(text);
  const told = retryAfterMs(text);
  const until = Date.now() + (told !== null ? told + 500 : limited ? 20_000 : UNHEALTHY_FOR_MS);
  unhealthy().set(model, until);
  if (limited) limitedUntil().set(model, until);
}

/**
 * This one request went wrong (the model wrote a broken tool call or JSON, or
 * the prompt was too long for it). The model itself is fine for everyone else.
 */
function onlyThisRequest(error: unknown): boolean {
  return (
    error instanceof SyntaxError ||
    (error instanceof Error && /^Groq (400|413|422):/.test(error.message))
  );
}

/** How long until any of these models is off its rate limit (0 if one is now). */
function limitWaitMs(models: string[]): number {
  const now = Date.now();
  return Math.max(0, Math.min(...models.map((m) => (limitedUntil().get(m) ?? 0) - now)));
}

/**
 * Tries each model in turn. If all are rate limited but one frees up soon,
 * waits for it and tries once more.
 */
async function firstThatWorks<T>(
  models: () => string[],
  run: (model: string) => Promise<T>,
): Promise<T> {
  let lastError: unknown = null;
  /** Models that answered but botched it: asking again would waste a request. */
  const botched = new Set<string>();
  // Every model is over its limit for a while: asking again only adds delay.
  const wait = limitWaitMs(models());
  if (wait > MAX_WAIT_MS) {
    throw new GroqUnavailableError(new Error("every model is over its limit"), wait);
  }
  for (let pass = 0; pass < 2; pass += 1) {
    for (const model of models()) {
      // Knocking on a door that is known to be shut only adds delay.
      if ((limitedUntil().get(model) ?? 0) > Date.now() + MAX_WAIT_MS) continue;
      if (botched.has(model)) continue;
      const startedAt = Date.now();
      try {
        return await run(model);
      } catch (error) {
        lastError = error;
        console.warn(
          `[groq] ${model} failed after ${Date.now() - startedAt}ms: ${
            error instanceof Error ? error.message.slice(0, 160) : String(error)
          }`,
        );
        if (onlyThisRequest(error)) botched.add(model);
        else markUnhealthy(model, error);
      }
    }
    const soonest =
      Math.min(...models().map((m) => unhealthy().get(m) ?? 0)) - Date.now();
    if (pass > 0 || soonest > MAX_WAIT_MS || models().every((m) => botched.has(m))) break;
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, soonest)));
  }
  throw new GroqUnavailableError(lastError, limitWaitMs(models()));
}

export type GroqToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type GroqMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: GroqToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export type GroqTool = {
  type: "function";
  function: { name: string; description?: string; parameters: unknown };
};

/** Gemini declarations → OpenAI-style tools (same JSON schemas). */
export function toGroqTools(declarations: FunctionDeclaration[]): GroqTool[] {
  return declarations.map((declaration) => ({
    type: "function",
    function: {
      name: declaration.name ?? "unknown",
      description: declaration.description,
      parameters: declaration.parametersJsonSchema ?? {
        type: "object",
        properties: {},
      },
    },
  }));
}

export class GroqUnavailableError extends Error {
  constructor(
    cause: unknown,
    /** When limits are the reason: how long until one lifts. */
    readonly retryAfterMs = 0,
  ) {
    super(
      `Groq is unavailable (${
        cause instanceof Error ? cause.message.slice(0, 160) : "unknown error"
      }).`,
    );
    this.name = "GroqUnavailableError";
  }
}

export type GroqStreamEvent =
  | { type: "text"; delta: string }
  | { type: "done"; toolCalls: GroqToolCall[]; content: string };

async function open(
  model: string,
  body: Record<string, unknown>,
  signal: AbortSignal,
): Promise<Response> {
  const apiKey = getGroqApiKey();
  if (!apiKey) throw new GroqUnavailableError(new Error("GROQ_API_KEY is not set"));
  const response = await fetch(GROQ_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model, ...body }),
    signal,
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 700);
    throw new Error(`Groq ${response.status}: ${detail}`);
  }
  return response;
}

/**
 * Streams one chat completion. Picks the first model that answers; once
 * tokens flow it stays on that model. Tool-call deltas are assembled.
 */
export async function streamGroq(params: {
  messages: GroqMessage[];
  tools?: GroqTool[];
  maxTokens?: number;
  /** Continue on this model if it is still working (mid tool loop). */
  model?: string;
  /** A model that just broke off this very reply. */
  avoid?: string;
}): Promise<{ model: string; events: AsyncGenerator<GroqStreamEvent> }> {
  // Prefer the model already used this turn, but any Groq model can take
  // over (no thought signatures, unlike Gemini).
  const models = () => {
    const all = groqModelChain();
    const ranked = [...all.filter((m) => m !== WEAK_IN_CHAT), ...all.filter((m) => m === WEAK_IN_CHAT)];
    const chain = ranked.length > 1 ? ranked.filter((m) => m !== params.avoid) : ranked;
    return params.model
      ? [params.model, ...chain.filter((m) => m !== params.model)]
      : chain;
  };
  return firstThatWorks(models, async (model) => {
    const abort = new AbortController();
    const startedAt = Date.now();
    const timer = setTimeout(
      () => abort.abort(new Error("timed out")),
      FIRST_TOKEN_TIMEOUT_MS,
    );
    try {
      const response = await open(
        model,
        {
          messages: params.messages,
          stream: true,
          // Free-tier limits count reserved output tokens; keep this modest.
          max_completion_tokens: params.maxTokens ?? 2500,
          ...(params.tools?.length
            ? { tools: params.tools, tool_choice: "auto" }
            : {}),
        },
        abort.signal,
      );
      console.info(`[groq] ${model} connected in ${Date.now() - startedAt}ms`);
      return { model, events: readStream(response) };
    } finally {
      clearTimeout(timer);
    }
  });
}

async function* readStream(response: Response): AsyncGenerator<GroqStreamEvent> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const calls: GroqToolCall[] = [];
  let content = "";
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline: number;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
      const parsed = JSON.parse(line.slice(6)) as {
        choices?: {
          delta?: {
            content?: string | null;
            tool_calls?: {
              index: number;
              id?: string;
              function?: { name?: string; arguments?: string };
            }[];
          };
        }[];
        error?: { message?: string };
      };
      if (parsed.error) throw new Error(parsed.error.message ?? "Groq stream error");
      const delta = parsed.choices?.[0]?.delta;
      if (delta?.content) {
        content += delta.content;
        yield { type: "text", delta: delta.content };
      }
      for (const call of delta?.tool_calls ?? []) {
        const slot = (calls[call.index] ??= {
          id: call.id ?? `call_${call.index}`,
          type: "function",
          function: { name: "", arguments: "" },
        });
        if (call.id) slot.id = call.id;
        if (call.function?.name) slot.function.name += call.function.name;
        if (call.function?.arguments) slot.function.arguments += call.function.arguments;
      }
    }
  }
  yield { type: "done", toolCalls: calls.filter(Boolean), content };
}

/**
 * GPT-OSS can be held to a schema while it writes, so it never returns broken
 * JSON. Strict mode wants closed objects and doesn't know list lengths.
 */
export function strictSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(strictSchema);
  if (!schema || typeof schema !== "object") return schema;
  const entries = Object.entries(schema).filter(([key]) => key !== "minItems" && key !== "maxItems");
  const next = Object.fromEntries(
    entries.map(([key, value]) => [key, strictSchema(value)]),
  );
  return next.type === "object" ? { ...next, additionalProperties: false } : next;
}

/** One non-streamed JSON completion (lessons, quiz, paper explanations). */
export async function groqJson(params: {
  system: string;
  user: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
  /** Short, simple rewrites: start with the smaller model. */
  light?: boolean;
}): Promise<unknown> {
  const models = () => {
    const chain = groqModelChain();
    const ready = (unhealthy().get(LIGHT_MODEL) ?? 0) < Date.now();
    return params.light && ready
      ? [LIGHT_MODEL, ...chain.filter((m) => m !== LIGHT_MODEL)]
      : chain;
  };
  return firstThatWorks(models, async (model) => {
    const strict = model.startsWith("openai/gpt-oss");
    const response = await open(
      model,
      {
        messages: [
          { role: "system", content: params.system },
          { role: "user", content: params.user },
        ],
        response_format: strict
          ? {
              type: "json_schema",
              json_schema: { name: "reply", strict: true, schema: strictSchema(params.schema) },
            }
          : { type: "json_object" },
        max_completion_tokens: params.maxTokens ?? 3000,
        // Hidden thinking counts as output; these prompts need little of it.
        ...(strict ? { reasoning_effort: "low" } : {}),
      },
      AbortSignal.timeout(30_000),
    );
    const body = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return JSON.parse(body.choices?.[0]?.message?.content ?? "") as unknown;
  });
}

/** Plain text completion (rolling summary). */
export async function groqText(params: {
  system: string;
  user: string;
  maxTokens?: number;
}): Promise<string> {
  const { events } = await streamGroq({
    messages: [
      { role: "system", content: params.system },
      { role: "user", content: params.user },
    ],
    maxTokens: params.maxTokens,
  });
  let text = "";
  for await (const event of events) {
    if (event.type === "text") text += event.delta;
  }
  return text.trim();
}
