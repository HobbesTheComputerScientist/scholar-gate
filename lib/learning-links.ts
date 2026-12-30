import { z } from "zod";

import type { ExperienceLevel, LearningLink } from "@/lib/db/types";

/**
 * Real videos and articles for an idea, found by search. Models never write
 * these links. Any source that fails is skipped; lessons work without them.
 */

const TIMEOUT_MS = 5_000;
const CANDIDATES = 4;

async function getJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "ResearchCoach/1.0", ...headers },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`);
  return response.json();
}

const wikiSchema = z.object({
  query: z
    .object({
      pages: z.array(
        z.object({
          index: z.number(),
          title: z.string(),
          fullurl: z.url(),
          pageprops: z.object({ disambiguation: z.string().optional() }).optional(),
        }),
      ),
    })
    .optional(),
});

async function encyclopedia(words: string): Promise<LearningLink[]> {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: words,
    gsrlimit: String(CANDIDATES),
    prop: "info|pageprops",
    ppprop: "disambiguation",
    inprop: "url",
    format: "json",
    formatversion: "2",
  });
  const body = wikiSchema.parse(await getJson(`https://en.wikipedia.org/w/api.php?${params}`));
  return (body.query?.pages ?? [])
    .filter((page) => page.pageprops?.disambiguation === undefined)
    .sort((a, b) => a.index - b.index)
    .map((page) => ({
      kind: "article",
      title: page.title,
      source: "Wikipedia",
      url: page.fullurl,
    }));
}

const worksSchema = z.object({
  results: z.array(
    z.object({
      display_name: z.string().nullable(),
      doi: z.url().nullable(),
      primary_location: z
        .object({ source: z.object({ display_name: z.string() }).nullish() })
        .nullish(),
    }),
  ),
});

/** A journal of real research rewritten for ages 8 to 15. */
const YOUNG_MINDS_ISSN = "2296-6846";

/** Student-friendly science for newer students; free review papers for others. */
async function reading(
  words: string,
  level: ExperienceLevel,
  limit = CANDIDATES,
): Promise<LearningLink[]> {
  const newer = level === "brand_new" || level === "some_familiarity";
  const topic = words.replace(/[^\p{L}\p{N}\s-]/gu, " ").trim();
  const params = new URLSearchParams({
    filter: [
      `title_and_abstract.search:${topic}`,
      newer
        ? `primary_location.source.issn:${YOUNG_MINDS_ISSN}`
        : "type:review,is_oa:true,language:en",
      "is_retracted:false",
    ].join(","),
    per_page: String(limit),
    select: "display_name,doi,primary_location",
  });
  const key = process.env.OPENALEX_API_KEY?.trim();
  if (key) params.set("api_key", key);
  const body = worksSchema.parse(await getJson(`https://api.openalex.org/works?${params}`));
  return body.results.flatMap((work) =>
    work.display_name && work.doi
      ? [
          {
            kind: "article" as const,
            title: work.display_name,
            source: newer
              ? "Frontiers for Young Minds, written for students"
              : `${work.primary_location?.source?.display_name ?? "Review paper"}, free review`,
            url: work.doi,
          },
        ]
      : [],
  );
}

const videosSchema = z.object({
  items: z.array(
    z.object({
      id: z.object({ videoId: z.string().regex(/^[\w-]{6,20}$/) }),
      snippet: z.object({ title: z.string(), channelTitle: z.string() }),
    }),
  ),
});

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&quot;": '"',
  "&#39;": "'",
  "&lt;": "<",
  "&gt;": ">",
};
const decode = (html: string) =>
  html.replace(/&(?:amp|quot|#39|lt|gt);/g, (entity) => ENTITIES[entity]);

/** Always works: a YouTube search for the idea. */
function videoSearch(words: string): LearningLink {
  return {
    kind: "video",
    title: `Videos about ${words}`,
    source: "YouTube search",
    url: `https://www.youtube.com/results?${new URLSearchParams({ search_query: `${words} explained` })}`,
  };
}

/** Exact videos when YOUTUBE_API_KEY is set (free: 100 searches a day). */
async function videos(words: string): Promise<LearningLink[]> {
  const key = process.env.YOUTUBE_API_KEY?.trim();
  if (!key) return [];
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    safeSearch: "strict",
    videoDuration: "medium",
    relevanceLanguage: "en",
    maxResults: String(CANDIDATES),
    q: `${words} explained`,
  });
  const body = videosSchema.parse(
    await getJson(`https://www.googleapis.com/youtube/v3/search?${params}`, {
      "X-goog-api-key": key,
    }),
  );
  return body.items.map((item) => ({
    kind: "video",
    title: decode(item.snippet.title),
    source: `${decode(item.snippet.channelTitle)} on YouTube`,
    url: `https://www.youtube.com/watch?v=${item.id.videoId}`,
  }));
}

/** One video, one student-level read, and one encyclopedia page per search. */
export async function linksForLesson(
  searches: string[],
  level: ExperienceLevel,
  /** The lesson's overall subject; keeps videos and reading on topic. */
  subject = "",
): Promise<LearningLink[][]> {
  const quiet = (work: Promise<LearningLink[]>) =>
    work.catch((error) => {
      console.warn("[links]", error instanceof Error ? error.message.slice(0, 160) : error);
      return [] as LearningLink[];
    });
  // Models sometimes write a whole phrase; long searches find nothing useful.
  const short = searches.map((words) => words.trim().split(/\s+/).slice(0, 4).join(" "));
  const onTopic = short.map((words) =>
    subject && !words.toLowerCase().includes(subject.toLowerCase())
      ? `${subject} ${words}`
      : words,
  );
  const [general, ...found] = await Promise.all([
    subject ? quiet(reading(subject, level, short.length)) : Promise.resolve([]),
    ...short.map((words, index) =>
      Promise.all([
        quiet(videos(onTopic[index])),
        quiet(reading(onTopic[index], level)),
        quiet(encyclopedia(words)),
      ]),
    ),
  ]);
  // Ideas in one lesson overlap; don't send them to the same page twice.
  const used = new Set<string>();
  const firstNew = (links: LearningLink[]) => {
    const link = links.find((row) => !used.has(row.url));
    if (link) used.add(link.url);
    return link;
  };
  return found.map(([clips, reads, pages], index) =>
    [
      firstNew(clips) ?? videoSearch(onTopic[index]),
      firstNew(reads) ?? firstNew(general),
      firstNew(pages),
    ].filter(
      (link) => link !== undefined,
    ),
  );
}
