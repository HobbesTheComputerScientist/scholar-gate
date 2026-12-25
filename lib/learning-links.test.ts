import { afterEach, describe, expect, it, vi } from "vitest";

import { linksForLesson } from "@/lib/learning-links";

const json = (body: unknown) => new Response(JSON.stringify(body));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("linksForLesson", () => {
  it("returns only links from the searches, never the same page twice", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "k");
    vi.stubGlobal("fetch", async (url: string) =>
      url.includes("wikipedia")
        ? json({
            query: {
              pages: [{ index: 1, title: "Sleep", fullurl: "https://en.wikipedia.org/wiki/Sleep" }],
            },
          })
        : url.includes("googleapis")
          ? json({ items: [{ id: { videoId: "abc123XYZ_-" }, snippet: { title: "Why &amp; how", channelTitle: "C" } }] })
          : json({ results: [] }),
    );
    const [first, second] = await linksForLesson(["sleep", "deep sleep"], "brand_new");
    expect(first.map((link) => link.title)).toEqual(["Why & how", "Sleep"]);
    expect(second).toHaveLength(1);
    expect(second[0].url).toContain("youtube.com/results?search_query=deep+sleep");
  });

  it("still offers a video search when every source is down", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
    const [links] = await linksForLesson(["sleep"], "advanced");
    expect(links.map((link) => link.source)).toEqual(["YouTube search"]);
  });
});
