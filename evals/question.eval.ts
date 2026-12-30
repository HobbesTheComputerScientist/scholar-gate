/** Live check of "Check my question": `npm run eval`. */
import { describe, expect, it } from "vitest";

import { explainPaper, reviewQuestion } from "@/lib/ai/study-aids";
import { emptyProjectState, type Discussion, type Paper } from "@/lib/db/types";

const ABSTRACT =
  "We tested 60 high school students. Those who napped for 60 minutes recalled more word pairs than those who stayed awake.";
const paper = {
  id: "p", userId: "u", projectId: "x", source: "openalex", externalId: "W1", title: "Naps and word recall in teens",
  authors: ["A. Test"], year: 2020, abstract: ABSTRACT, url: null, citationCount: 1, stance: "neutral",
  doi: null, publicationYear: 2020, openAccessUrl: null, createdAt: "",
} satisfies Paper;
const said = (kind: Discussion["kind"], targetId: string, lens: string, answer: string): Discussion => ({
  kind, targetId, next: null, turns: [{ lens, question: "?", answer, feedback: "ok", effort: "solid" }],
});

describe("study aids (live AI)", () => {
  it("checks the question against the student's own reading, without rewriting it", async () => {
    const question = "Do one-hour naps help high school students remember word pairs better than staying awake?";
    const review = await reviewQuestion(
      question,
      {
        ...emptyProjectState("some_familiarity"),
        interest: "naps and memory in teens", constraints: ["six weeks"],
        discussions: [said("paper", "W1", "claim", "Teens who napped for an hour remembered more word pairs than teens who stayed awake")],
        synthesis: said("synthesis", "papers", "gap", "Nobody tested short naps at home"),
      },
      [paper],
    );
    console.log(JSON.stringify(review, null, 1));
    const settled = review.tests.find((test) => test.name === "Not already settled");
    expect(settled?.verdict).not.toBe("good");
    const all = [...review.tests.map((test) => test.comment), review.nextStep].join(" ");
    expect(all).not.toMatch(/you could (ask|write|phrase)|reword (it )?(as|to)|try ["“]/i);
  }, 60_000);

  it("explains a paper and asks about its method without judging it", async () => {
    const said = await explainPaper({ title: paper.title, abstract: ABSTRACT, topic: "naps" });
    console.log(JSON.stringify(said, null, 1));
    expect(said.lookFor).toMatch(/\?$/);
    expect(said.lookFor).not.toMatch(/too small|only 60|biased|weak|limitation/i);
  }, 60_000);
});
