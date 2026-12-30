import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { runCoach, type CoachEvent } from "@/lib/ai/run-coach";
import { emptyProjectState } from "@/lib/db/types";

const sse = (...rows: unknown[]) =>
  new Response(rows.map((row) => `data: ${JSON.stringify(row)}\n\n`).join(""));
const BROKEN = { error: { message: "Tool choice is none, but model called a tool" } };
const says = (content: string) => ({ choices: [{ delta: { content } }] });

async function run() {
  const events: CoachEvent[] = [];
  for await (const event of runCoach({
    projectName: "Naps", state: { ...emptyProjectState(), interest: "naps and memory in teens" },
    papers: [], decisions: [], latestSummary: null, recentMessages: [], userMessage: "What is a sample?",
  })) events.push(event);
  return {
    text: events.flatMap((event) => (event.type === "text" ? event.delta : [])).join(""),
    notices: events.filter((event) => event.type === "notice"),
  };
}

beforeEach(() => {
  vi.stubEnv("GROQ_API_KEY", "test");
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("GROQ_MODEL", "");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  const store = globalThis as Record<string, unknown>;
  delete store.__researchCoachGroqUnhealthy;
  delete store.__researchCoachGroqLimited;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("asks another model when one breaks off before writing anything", async () => {
  const used: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const { model } = JSON.parse(String(init.body)) as { model: string };
    used.push(model);
    return used.length === 1 ? sse(BROKEN) : sse(says("A small part of a group."));
  });
  expect(await run()).toEqual({ text: "A small part of a group.", notices: [] });
  // The model that is weak in chat waits until the others have failed.
  expect(used).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
});

it("keeps what was written if a reply breaks in the middle", async () => {
  vi.stubGlobal("fetch", async () => sse(says("A sample is"), BROKEN));
  const { text, notices } = await run();
  expect(text).toBe("A sample is");
  expect(notices).toHaveLength(1);
});

it("gives a backup reply, not an error, when every try breaks", async () => {
  vi.stubGlobal("fetch", async () => sse(BROKEN));
  const { text, notices } = await run();
  expect(text.length).toBeGreaterThan(20);
  expect(notices).toHaveLength(1);
});

it("never shows the student the coach's instructions, and still answers", async () => {
  let calls = 0;
  vi.stubGlobal("fetch", async () =>
    ++calls === 1
      ? sse(says("Let me check two things from the instr"), says("uctions:\n- I should call `update_"), says("state` first."))
      : sse(says("A sample is part of a group.\n"), says("\nWho would be in yours?")),
  );
  const { text } = await run();
  expect(text).toBe("A sample is part of a group.\n\nWho would be in yours?");
});

it("asks again when a model talks about its own thinking instead of answering", async () => {
  let calls = 0;
  vi.stubGlobal("fetch", async () =>
    ++calls === 1
      ? sse(says("I don't have any steps from this conversation, so there's no earlier thinking for me to reproduce here."))
      : sse(says("What would you compare your naps with?")),
  );
  expect((await run()).text).toBe("What would you compare your naps with?");
});
