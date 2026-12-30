import { expect, it } from "vitest";

import { writeIdea, writeLesson } from "@/lib/ai/study-aids";
import { emptyProjectState } from "@/lib/db/types";
import { MAX_IDEAS } from "@/lib/lesson";

const show = (label: string, ideas: { title: string; summary: string }[]) =>
  console.log(`\n${label}: ${ideas.length}\n${ideas.map((row) => `- ${row.title} (${row.summary.split(" ").length} words)`).join("\n")}`);

it("fits the number of ideas to the topic, and adds one they ask for", async () => {
  const narrow = {
    ...emptyProjectState("intermediate"),
    interest: "How the color of a mug changes how sweet hot chocolate tastes",
    background: "I took AP Psychology and know how taste and color perception work.",
  };
  const broad = {
    ...emptyProjectState("brand_new"),
    interest: "How social media, sleep, and school stress together affect teens' mental health",
    background: "Nothing yet",
  };
  const small = await writeLesson(narrow);
  show("NARROW", small);
  const big = await writeLesson(broad);
  show("BROAD", big);
  expect(small.length).toBeLessThan(big.length);
  expect(big.length).toBeLessThanOrEqual(MAX_IDEAS);
  const extra = await writeIdea({ ...narrow, keyConcepts: small }, "why expectations change taste");
  show("ADDED", [extra]);
  expect(`${extra.title} ${extra.summary}`).toMatch(/expect/i);
}, 90_000);
