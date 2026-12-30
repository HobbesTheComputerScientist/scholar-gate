import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearPaperCache } from "@/lib/papers/cache";
import { PaperSearchError, getOpenAlexWork, searchOpenAlex } from "@/lib/papers/openalex";

const work = { id: "https://openalex.org/W1", display_name: "Sleep and memory", publication_year: 2020 };
const found = () => Promise.resolve(Response.json({ results: [work] }));
const busy = () => Promise.resolve(new Response("", { status: 429 }));

describe("paper lookups", () => {
  beforeEach(() => {
    clearPaperCache();
    vi.useFakeTimers();
  });
  afterEach(() => {
    clearPaperCache();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  /** Runs a lookup without really waiting for the pause between tries. */
  async function settle<T>(lookup: Promise<T>) {
    const result = lookup.then((value) => ({ value }), (error: unknown) => ({ error }));
    await vi.runAllTimersAsync();
    return result as Promise<{ value?: T; error?: unknown }>;
  }

  it("asks OpenAlex once when a class searches the same words", async () => {
    const fetch = vi.fn(found);
    vi.stubGlobal("fetch", fetch);
    const all = await settle(
      Promise.all([searchOpenAlex("sleep memory"), searchOpenAlex("  Sleep   Memory ")]),
    );
    await settle(searchOpenAlex("sleep memory"));
    expect(all.value?.map((hits) => hits[0].externalId)).toEqual(["W1", "W1"]);
    expect(fetch).toHaveBeenCalledTimes(1);
    await settle(searchOpenAlex("sleep memory", { mode: "foundational" }));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("tries again once when OpenAlex is briefly busy", async () => {
    const fetch = vi.fn(found).mockImplementationOnce(busy);
    vi.stubGlobal("fetch", fetch);
    expect((await settle(searchOpenAlex("naps"))).value).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("uses an older answer during an outage, and never remembers a failure", async () => {
    vi.stubGlobal("fetch", vi.fn(found));
    await settle(searchOpenAlex("naps"));
    vi.setSystemTime(Date.now() + 2 * 60 * 60_000);
    vi.stubGlobal("fetch", vi.fn(busy));
    expect((await settle(searchOpenAlex("naps"))).value).toHaveLength(1);
    expect((await settle(searchOpenAlex("new words"))).error).toBeInstanceOf(PaperSearchError);
    vi.stubGlobal("fetch", vi.fn(found));
    expect((await settle(searchOpenAlex("new words"))).value).toHaveLength(1);
  });

  it("can't be changed by one person for everyone else", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(Response.json(work))));
    const first = (await settle(getOpenAlexWork("W1"))).value!;
    first.title = "Changed";
    expect((await settle(getOpenAlexWork("W1"))).value?.title).toBe("Sleep and memory");
  });
});
