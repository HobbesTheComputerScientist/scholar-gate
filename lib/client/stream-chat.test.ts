import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/client/api";
import { isAnswered, streamChat, type ChatEvent } from "@/lib/client/stream-chat";

const reply = (...events: ChatEvent[]) =>
  vi.stubGlobal("fetch", async () =>
    new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("")));

describe("chat over a shaky connection", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("notices when an answer stops before its end", async () => {
    const seen: string[] = [];
    reply({ type: "text", delta: "Naps can" });
    await expect(streamChat("p", "hi", (event) => seen.push(event.delta ?? ""))).rejects.toThrow(/dropped/);
    expect(seen).toEqual(["Naps can"]);
    reply({ type: "text", delta: "Hi" }, { type: "done" });
    await expect(streamChat("p", "hi", () => {})).resolves.toBeUndefined();
  });

  it("tells a refusal apart from a lost connection", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ error: "Slow down" }, { status: 429 }));
    await expect(streamChat("p", "hi", () => {})).rejects.toBeInstanceOf(ApiError);
  });

  it("only accepts a saved answer to this very message", () => {
    const mine = { id: "1", role: "user", content: "hi" };
    const coach = { id: "2", role: "assistant", content: "Hello" };
    expect(isAnswered([mine, coach], "hi", [mine])).toBe(true);
    expect(isAnswered([mine, coach], "hi", [mine, coach])).toBe(false);
    expect(isAnswered([mine, coach, mine], "hi", [])).toBe(false);
    expect(isAnswered([mine, coach], "why?", [])).toBe(false);
  });
});
