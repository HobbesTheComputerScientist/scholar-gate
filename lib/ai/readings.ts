import { SAVE_LINK_PREFIX } from "@/lib/papers/save-link";
import { searchOpenAlex, type PaperHit } from "@/lib/papers/openalex";
import type { LearningLink } from "@/lib/db/types";

/** Max readings shown under one coach reply. */
const MAX_READINGS = 4;

/**
 * Turns the coach's search queries into REAL papers from OpenAlex. The coach
 * never writes titles itself; only these results are shown as readings.
 */
export async function findReadings(queries: string[]): Promise<PaperHit[]> {
  const results = await Promise.all(
    queries.slice(0, 3).map((query) =>
      searchOpenAlex(query, { mode: "foundational", limit: 3 }).catch(
        () => [] as PaperHit[],
      ),
    ),
  );
  const seen = new Set<string>();
  const hits: PaperHit[] = [];
  for (const hit of results.flat()) {
    if (seen.has(hit.externalId)) continue;
    seen.add(hit.externalId);
    hits.push(hit);
    if (hits.length >= MAX_READINGS) break;
  }
  return hits;
}

function escapeMarkdown(text: string): string {
  return text.replace(/([[\]*_`])/g, "\\$1");
}

/** Markdown block appended to the coach's reply (and stored with it). */
export function formatReadings(
  queries: string[],
  hits: PaperHit[],
  links: LearningLink[] = [],
): string {
  const easier = links.length
    ? `\n\n**Start here: easier to read or watch**\n${links
        .map(
          (link) =>
            `- ${link.kind === "video" ? "Watch" : "Read"}: [${escapeMarkdown(link.title)}](<${link.url}>) — ${escapeMarkdown(link.source)}`,
        )
        .join("\n")}`
    : "";
  if (hits.length === 0) {
    return `\n\n---\nI looked for papers on ${queries
      .map((q) => `"${q}"`)
      .join(", ")} but didn't find a good match. Try other words in **Find papers**.${easier}`;
  }
  const lines = hits.map((hit) => {
    const authors =
      hit.authors.slice(0, 2).join(", ") + (hit.authors.length > 2 ? " et al." : "");
    const link = hit.openAccessUrl ?? hit.url;
    const title = escapeMarkdown(hit.title);
    const meta = [authors, hit.year, hit.openAccessUrl ? "free to read" : null]
      .filter(Boolean)
      .join(" · ");
    return `- ${link ? `[${title}](<${link}>)` : title} — ${meta} [Save](${SAVE_LINK_PREFIX}${hit.externalId})`;
  });
  return `\n\n---${easier}\n\n**Real papers to read**\n${lines.join("\n")}`;
}
