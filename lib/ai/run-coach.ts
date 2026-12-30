import {
  FunctionCallingConfigMode,
  type Content,
  type FunctionCall,
  type GenerateContentResponse,
  type Part,
} from "@google/genai";

import {
  DEFAULT_GEMINI_SUMMARY_MODEL,
  GeminiUnavailableError,
  generateWithFallback,
  getGeminiApiKey,
  streamWithFallback,
} from "@/lib/ai/gemini";
import { withoutBackstage } from "@/lib/ai/backstage";
import {
  GroqUnavailableError,
  getGroqApiKey,
  groqText,
  streamGroq,
  toGroqTools,
  type GroqMessage,
} from "@/lib/ai/groq";
import { roughly } from "@/lib/ai/json";
import { localCoach } from "@/lib/ai/local-coach";
import { findReadings } from "@/lib/ai/readings";
import { linksForLesson } from "@/lib/learning-links";
import { coachTools } from "@/lib/ai/tools";
import { keepOwnWords } from "@/lib/own-words";
import { asIdeas } from "@/lib/patches/as-ideas";
import {
  recommendReadingsPayloadSchema,
  updateProfilePayloadSchema,
  validateToolOutput,
} from "@/lib/db/schema";
import type { ExperienceLevel, LearningLink, PatchTool } from "@/lib/db/types";
import type { PaperHit } from "@/lib/papers/openalex";
import type { AssembleInput } from "@/lib/prompt/assemble";
import { assemblePrompt } from "@/lib/prompt/assemble";

export type CoachEvent =
  | { type: "text"; delta: string }
  | { type: "patch"; tool: PatchTool; payload: Record<string, unknown> }
  /** Profile fields applied directly (no review step). */
  | { type: "profile"; payload: Record<string, unknown> }
  /** Real OpenAlex papers found for the coach's search queries. */
  | { type: "readings"; queries: string[]; hits: PaperHit[]; links: LearningLink[] }
  | { type: "notice"; message: string };

/** Teaching replies are long; leave room for thinking plus a full answer. */
const COACH_MAX_OUTPUT_TOKENS = 8192;

function normalizeToolPayload(args: unknown): unknown {
  if (!args || typeof args !== "object") {
    return {};
  }
  const payload = { ...(args as Record<string, unknown>) };
  for (const key of ["chosenQuestion", "noveltyClaim", "rationale"] as const) {
    if (payload[key] === "") {
      payload[key] = null;
    }
  }
  return payload;
}

/** What tool calls need to know about the student. */
type Student = {
  level: ExperienceLevel;
  /** Everything they have written, to check suggestions against. */
  mine: string[];
  savedIdeas: string[];
};

function studentOf({ state, decisions, recentMessages, userMessage }: AssembleInput): Student {
  const discussions = [...state.discussions, ...(state.synthesis ? [state.synthesis] : [])];
  return {
    level: state.experienceLevel,
    savedIdeas: state.candidateQuestions.map((idea) => idea.text),
    mine: [
      userMessage,
      ...recentMessages.filter((row) => row.role === "user").map((row) => row.content),
      state.interest,
      state.background,
      ...state.candidateQuestions.map((idea) => idea.text),
      state.chosenQuestion ?? "",
      state.noveltyClaim ?? "",
      ...state.studentTakeaways,
      ...discussions.flatMap((row) => row.turns.map((turn) => turn.answer)),
      ...decisions.map((row) => row.rationale ?? ""),
    ],
  };
}

type ToolOutcome = { events: CoachEvent[]; response: Record<string, unknown> };

/**
 * Runs one tool call server-side. Returns the events for the chat stream and
 * the functionResponse sent back to the model so it can keep writing.
 */
async function handleToolCall(
  name: string,
  args: unknown,
  { level, mine, savedIdeas }: Student,
): Promise<ToolOutcome> {
  try {
    if (name === "update_profile") {
      const payload = updateProfilePayloadSchema.parse(args ?? {});
      return {
        events: [{ type: "profile", payload }],
        response: { status: "applied", fields: Object.keys(payload) },
      };
    }
    if (name === "recommend_readings") {
      const { queries } = recommendReadingsPayloadSchema.parse(args ?? {});
      const [hits, [links]] = await Promise.all([
        findReadings(queries),
        linksForLesson(queries.slice(0, 1), level),
      ]);
      return {
        events: [{ type: "readings", queries, hits, links }],
        response: {
          note: "The app lists these real papers with Save buttons, plus an easier article and a video, under your reply. Now write at most 120 words: name the ONE to start with and why it fits their project, using only its abstract excerpt, then one question or next step. No list, no table, no search tips, no reading guide. Never state a finding that is not in an excerpt below.",
          papers: hits.map((hit) => ({
            title: hit.title,
            authors: hit.authors.slice(0, 3),
            year: hit.year,
            citations: hit.citationCount,
            freeToRead: Boolean(hit.openAccessUrl),
            abstractExcerpt:
              hit.abstract?.slice(0, 600) ??
              "(no abstract: say nothing about its findings)",
          })),
        },
      };
    }
    const validated = validateToolOutput(name, normalizeToolPayload(args));
    const { payload, dropped } = keepOwnWords(
      asIdeas(validated.payload as Record<string, unknown>),
      mine,
      savedIdeas,
    );
    const notTheirs =
      "The student never said this, so it was not offered. Don't say you added a save button for it, and don't write it for them: ask a question that helps them say it.";
    const empty = !Object.values(payload).some((value) => value !== null && value !== undefined);
    if (empty) {
      return {
        events: [],
        response: dropped > 0 ? { status: "rejected", note: notTheirs } : { status: "nothing new to save" },
      };
    }
    return {
      events: [{ type: "patch", tool: validated.tool, payload }],
      response: {
        status: "proposed",
        ...(dropped > 0 ? { leftOut: notTheirs } : {}),
        note: "Shown to the student as a suggestion; it is saved only if they accept it.",
      },
    };
  } catch (error) {
    // Invalid tool JSON is never written; the model is told so.
    return {
      events: [],
      response: {
        error: `Invalid arguments: ${
          error instanceof Error ? error.message.slice(0, 200) : "unknown"
        }`,
      },
    };
  }
}

async function* localFallback(input: AssembleInput): AsyncGenerator<CoachEvent> {
  const result = localCoach(input);
  yield { type: "text", delta: result.text };
  for (const patch of result.patches) {
    const outcome = await handleToolCall(
      patch.tool,
      patch.payload,
      studentOf(input),
    );
    yield* outcome.events;
  }
}

/** Tool rounds per student message (each round may call several tools). */
const MAX_TOOL_ROUNDS = 3;

/** Groq free tier is ~8k tokens/min per model; keep tool rounds tight. */
const GROQ_TOOL_ROUNDS = 2;

const busyNotice = (waitMs = 0) =>
  `The AI is busy right now, so this is a short backup reply. Ask again in ${roughly(waitMs)} for a full answer.`;
const CUT_SHORT_NOTICE =
  'The AI service got busy and the reply was cut short. Say "continue" to get the rest.';

function parseArgs(raw: string): unknown {
  try {
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return null;
  }
}

const WRITE_NOW: GroqMessage = {
  role: "user",
  content: "(Write your reply to the student now, using what you have. No more tool calls.)",
};

/** Groq tool loop (OpenAI-style messages). Fast primary provider. */
async function* runGroqCoach(
  assembled: { system: string; user: string },
  student: Student,
): AsyncGenerator<CoachEvent> {
  const tools = toGroqTools(coachTools);
  const messages: GroqMessage[] = [
    { role: "system", content: assembled.system },
    { role: "user", content: assembled.user },
  ];
  let model: string | undefined;
  let wroteText = false;

  for (let round = 0; round <= GROQ_TOOL_ROUNDS; round += 1) {
    // Last round: no tools, so the model must write its reply.
    const offerTools = round < GROQ_TOOL_ROUNDS;
    let calls: { id: string; name: string; arguments: string }[] = [];
    let content = "";
    let avoid: string | undefined;
    for (let attempt = 0; ; attempt += 1) {
      const started = await streamGroq({
        messages: offerTools ? messages : [...messages, WRITE_NOW],
        tools: offerTools ? tools : undefined,
        model: avoid ? undefined : model,
        avoid,
      });
      model = started.model;
      let wroteNow = false;
      const spoken = withoutBackstage();
      try {
        for await (const event of started.events) {
          if (event.type === "text") {
            const delta = spoken.push(event.delta);
            if (!delta) continue;
            if (delta.trim()) wroteText = wroteNow = true;
            yield { type: "text", delta };
          } else {
            const rest = spoken.end();
            if (rest.trim()) wroteText = wroteNow = true;
            if (rest) yield { type: "text", delta: rest };
            content = event.content;
            calls = event.toolCalls.map((call) => ({
              id: call.id,
              name: call.function.name,
              arguments: call.function.arguments,
            }));
          }
        }
        break;
      } catch (error) {
        const rest = spoken.end();
        if (rest.trim()) {
          wroteText = wroteNow = true;
          yield { type: "text", delta: rest };
        }
        // A model can break off before writing anything, for example by calling
        // a tool it wasn't offered. Another model can still answer.
        if (wroteNow || attempt > 0) throw error;
        console.warn(`[coach] ${model} broke off; asking another model.`);
        avoid = model;
      }
    }

    if (calls.length === 0) {
      if (wroteText) return;
      continue; // empty turn: next round (eventually without tools)
    }

    messages.push({
      role: "assistant",
      content: content || null,
      tool_calls: calls.map((call) => ({
        id: call.id,
        type: "function",
        function: { name: call.name, arguments: call.arguments },
      })),
    });
    for (const call of calls) {
      const args = parseArgs(call.arguments);
      const outcome =
        args === null
          ? { events: [], response: { error: "Arguments were not valid JSON." } }
          : await handleToolCall(call.name, args, student);
      yield* outcome.events;
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(outcome.response),
      });
    }
  }
}

export async function* runCoach(
  input: AssembleInput,
): AsyncGenerator<CoachEvent> {
  const assembled = assemblePrompt(input);
  let waitMs = 0;

  if (getGroqApiKey()) {
    let wroteText = false;
    try {
      for await (const event of runGroqCoach(assembled, studentOf(input))) {
        if (event.type === "text" && event.delta.trim()) wroteText = true;
        yield event;
      }
      if (wroteText) return;
    } catch (error) {
      console.warn(
        `[coach] Groq failed: ${
          error instanceof Error ? error.message.slice(0, 160) : String(error)
        }`,
      );
      if (wroteText) {
        yield { type: "notice", message: CUT_SHORT_NOTICE };
        return;
      }
      if (error instanceof GroqUnavailableError) waitMs = error.retryAfterMs;
      // Anything else: a short backup reply is better than none.
    }
    // Groq produced nothing usable: fall through to Gemini / built-in reply.
  }

  if (!getGeminiApiKey()) {
    if (getGroqApiKey()) {
      yield { type: "notice", message: busyNotice(waitMs) };
    }
    yield* localFallback(input);
    return;
  }

  const config = {
    systemInstruction: assembled.system,
    maxOutputTokens: COACH_MAX_OUTPUT_TOKENS,
    tools: [{ functionDeclarations: coachTools }],
    automaticFunctionCalling: { disable: true },
    toolConfig: {
      functionCallingConfig: { mode: FunctionCallingConfigMode.AUTO },
    },
  };
  const contents: Content[] = [
    { role: "user", parts: [{ text: assembled.user }] },
  ];
  let model: string | undefined;
  let wroteText = false;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    let stream: AsyncGenerator<GenerateContentResponse>;
    try {
      // Later rounds must stay on the same model: Gemini 3 signs its tool
      // calls (thought signatures) and only that model accepts them back.
      const started = await streamWithFallback({
        contents,
        config,
        primaryModel: model,
        pinModel: round > 0,
      });
      stream = started.stream;
      model = started.model;
    } catch (error) {
      if (!(error instanceof GeminiUnavailableError)) throw error;
      if (wroteText) return;
      yield { type: "notice", message: busyNotice(waitMs) };
      yield* localFallback(input);
      return;
    }

    const modelParts: Part[] = [];
    const calls: FunctionCall[] = [];
    try {
      for await (const chunk of stream) {
        if (chunk.text) {
          wroteText = true;
          yield { type: "text", delta: chunk.text };
        }
        for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
          modelParts.push(part);
          if (part.functionCall?.name) calls.push(part.functionCall);
        }
      }
    } catch (error) {
      // The model can drop mid-reply (e.g. 503 under load). Keep what was
      // written instead of failing the whole turn.
      console.warn(
        `[coach] stream from ${model} broke: ${
          error instanceof Error ? error.message.slice(0, 120) : String(error)
        }`,
      );
      if (wroteText) {
        yield { type: "notice", message: CUT_SHORT_NOTICE };
        return;
      }
      yield { type: "notice", message: busyNotice(waitMs) };
      yield* localFallback(input);
      return;
    }

    if (calls.length === 0) break;

    const responses: Part[] = [];
    for (const call of calls) {
      const outcome = await handleToolCall(
        call.name!,
        call.args,
        studentOf(input),
      );
      yield* outcome.events;
      responses.push({
        functionResponse: {
          id: call.id,
          name: call.name,
          response: outcome.response,
        },
      });
    }
    contents.push({ role: "model", parts: modelParts });
    contents.push({ role: "user", parts: responses });
  }

  if (!wroteText) {
    yield* localFallback(input);
  }
}

const SUMMARY_INSTRUCTION =
  "Now write a concise summary of this student's progress and open threads, using only facts given above. Do not invent citations. Do not call tools.";

export async function runRollingSummary(input: AssembleInput): Promise<string | null> {
  const assembled = assemblePrompt(input);
  if (getGroqApiKey()) {
    try {
      const text = await groqText({
        system: `${assembled.system}\n\n${SUMMARY_INSTRUCTION}`,
        user: assembled.user,
        maxTokens: 1200,
      });
      if (text) return text;
    } catch {
      // fall through to Gemini
    }
  }
  if (!getGeminiApiKey()) {
    return null;
  }

  const { response } = await generateWithFallback({
    primaryModel:
      process.env.GEMINI_SUMMARY_MODEL?.trim() || DEFAULT_GEMINI_SUMMARY_MODEL,
    contents: assembled.user,
    config: {
      systemInstruction: `${assembled.system}\n\n${SUMMARY_INSTRUCTION}`,
      maxOutputTokens: 600,
      tools: [],
    },
  });

  const text = response.text?.trim();
  return text || null;
}
