import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getGeminiApiKey } from "@/lib/ai/gemini";
import { DEFAULT_GROQ_MODELS, retryAfterMs } from "@/lib/ai/groq";
import { AiBusyError, busyMessage, jsonCompletion, orBusy } from "@/lib/ai/json";
import { handleApiError } from "@/lib/api/http";

const ask = () =>
  orBusy("test", () => jsonCompletion({ system: "s", user: "u", schema: { type: "object" } }));
const limited = (wait: string) => () =>
  Promise.resolve(new Response(`Rate limit reached. Please try again in ${wait}.`, { status: 429 }));

describe("AI limits", () => {
  beforeEach(() => {
    vi.stubEnv("GROQ_API_KEY", "test");
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("GROQ_MODEL", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const store = globalThis as Record<string, unknown>;
    delete store.__researchCoachGroqUnhealthy;
    delete store.__researchCoachGroqLimited;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reads every way Groq writes a wait", () => {
    expect(retryAfterMs("Please try again in 1.53s.")).toBe(1530);
    expect(retryAfterMs("Please try again in 640ms. Visit")).toBe(640);
    expect(retryAfterMs("Please try again in 14m24s.")).toBe(864_000);
    expect(retryAfterMs("Please try again in 2h3m0.5s.")).toBe(7_380_500);
    expect(retryAfterMs("Bad request")).toBeNull();
  });

  it("tells the student the real wait, then stops calling Groq until it ends", async () => {
    const groq = vi.fn(limited("2h10m0s"));
    vi.stubGlobal("fetch", groq);
    const error = await ask().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiBusyError);
    expect((error as Error).message).toMatch(/about 3 hours.*work is saved/);
    expect(groq).toHaveBeenCalledTimes(DEFAULT_GROQ_MODELS.length);

    await expect(ask()).rejects.toThrow(/about 3 hours/);
    expect(groq).toHaveBeenCalledTimes(DEFAULT_GROQ_MODELS.length);
  });

  it("uses a model that still has room when another is out for the day", async () => {
    const reply = () =>
      Promise.resolve(Response.json({ choices: [{ message: { content: '{"ok":true}' } }] }));
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) =>
        String(init.body).includes(DEFAULT_GROQ_MODELS[0]) ? limited("5h0m0s")() : reply(),
      ),
    );
    await expect(ask()).resolves.toEqual({ ok: true });
  });

  it("waits out a short limit instead of giving up", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        ++calls <= DEFAULT_GROQ_MODELS.length
          ? limited("20ms")()
          : Promise.resolve(Response.json({ choices: [{ message: { content: '{"ok":true}' } }] })),
      ),
    );
    await expect(ask()).resolves.toEqual({ ok: true });
  });

  it("doesn't bench a model for everyone because one request went wrong", async () => {
    const used: string[] = [];
    let broken = true;
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => {
        const { model } = JSON.parse(String(init.body)) as { model: string };
        used.push(model);
        return Promise.resolve(
          broken && model === DEFAULT_GROQ_MODELS[0]
            ? new Response("tool_use_failed", { status: 400 })
            : Response.json({ choices: [{ message: { content: '{"ok":true}' } }] }),
        );
      }),
    );
    await expect(ask()).resolves.toEqual({ ok: true });
    broken = false;
    await ask();
    expect(used).toEqual([DEFAULT_GROQ_MODELS[0], DEFAULT_GROQ_MODELS[1], DEFAULT_GROQ_MODELS[0]]);
  });

  it("asks each model once when the request itself is the problem", async () => {
    const groq = vi.fn(async () => new Response("bad request", { status: 400 }));
    vi.stubGlobal("fetch", groq);
    await expect(ask()).rejects.toBeInstanceOf(AiBusyError);
    expect(groq).toHaveBeenCalledTimes(DEFAULT_GROQ_MODELS.length);
  });

  it("skips a model that is out for the day while another has room", async () => {
    const used: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => {
        const { model } = JSON.parse(String(init.body)) as { model: string };
        used.push(model);
        return model === DEFAULT_GROQ_MODELS[2]
          ? Promise.resolve(Response.json({ choices: [{ message: { content: '{"ok":true}' } }] }))
          : limited("5h0m0s")();
      }),
    );
    await ask();
    await ask();
    expect(used).toEqual([...DEFAULT_GROQ_MODELS, DEFAULT_GROQ_MODELS[2]]);
  });

  it("sends the wait with the error, and never says to retry too soon", () => {
    const response = handleApiError(new AiBusyError(864_000));
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("864");
    expect(busyMessage(864_000)).toContain("about 15 minutes");
    expect(busyMessage()).toContain("about a minute");
  });
});

describe("Gemini", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("stays off on a hosted site unless every user is an adult", () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    vi.stubEnv("GEMINI_ALL_USERS_ARE_ADULTS", "");
    vi.stubEnv("VERCEL", "");
    expect(getGeminiApiKey()).toBe("test");
    vi.stubEnv("VERCEL", "1");
    expect(getGeminiApiKey()).toBeUndefined();
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(getGeminiApiKey()).toBeUndefined();
    vi.stubEnv("GEMINI_ALL_USERS_ARE_ADULTS", "true");
    expect(getGeminiApiKey()).toBe("test");
  });
});
