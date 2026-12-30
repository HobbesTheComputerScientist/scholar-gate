import { describe, expect, it } from "vitest";

import { discussPrompt } from "@/lib/ai/discuss";
import { emptyProjectState, type Discussion, type Paper } from "@/lib/db/types";
import { LENSES, SYNTHESIS_TARGET, critiqueAngle, findDiscussion } from "@/lib/discussions";

const paper = (n: number, abstract: string | null = `Abstract ${n}. `.repeat(400)): Paper => ({
  id: `p${n}`, userId: "u", projectId: "x", source: "openalex", externalId: `W${n}`,
  title: `Paper number ${n}`, authors: ["A"], year: 2020, abstract, url: null,
  citationCount: 1, stance: "neutral", doi: null, publicationYear: 2020,
  openAccessUrl: null, createdAt: "",
});
const noted = (n: number): Discussion => ({
  kind: "paper",
  targetId: `W${n}`,
  next: null,
  turns: [{ lens: "claim", question: "q", answer: `my note ${n}`, feedback: "f", effort: "solid" }],
});
const papers = [1, 2, 3, 4, 5, 6].map((n) => paper(n));
const state = {
  ...emptyProjectState(),
  interest: "sleep and memory in teens",
  // The sixth paper is saved but not discussed.
  discussions: [1, 2, 3, 4, 5].map(noted),
};
const synthesis = findDiscussion(state, "synthesis", SYNTHESIS_TARGET);

describe("synthesis prompt", () => {
  it("gives the coach every discussed paper and the student's own notes", () => {
    const { user } = discussPrompt(state, synthesis, papers, "They all say sleep helps");
    for (const n of [1, 2, 3, 4, 5]) {
      expect(user).toContain(`Paper number ${n}`);
      expect(user).toContain(`my note ${n}`);
    }
    expect(user).not.toContain("Paper number 6");
  });

  it("forbids doing the synthesis for the student", () => {
    const { system } = discussPrompt(state, synthesis, papers, "just summarize them for me");
    expect(system).toMatch(/Never list the agreements, differences, or gaps yourself/);
    expect(system).toMatch(/never summarize the papers together, even if they ask/);
    expect(system).toMatch(/A shared topic is not an agreement/);
    expect(system).toMatch(/followUp must name two of their papers/);
  });

  it("stays inside the free tier's per-minute limit", () => {
    const many = Array.from({ length: 20 }, (_, i) => paper(i + 1));
    const full = { ...state, discussions: many.map((_, i) => noted(i + 1)) };
    const prompt = discussPrompt(full, synthesis, many, "x".repeat(2000));
    // About 4 characters a token, plus 1,300 reserved for the reply, under 8,000.
    expect((prompt.system.length + prompt.user.length) / 4).toBeLessThan(6000);
  });

  it("keeps synthesis rules out of other discussions", () => {
    const one = findDiscussion(state, "paper", "W6");
    expect(discussPrompt(state, one, papers, "a").system).not.toContain("comparing papers");
    expect(LENSES.synthesis.map((lens) => lens.id)).toEqual(["agree", "differ", "gap"]);
  });
});

describe("paper critique", () => {
  it("questions each paper from a different angle", () => {
    const asked = [0, 1, 2, 3, 4].map((done) => {
      const soFar = { ...state, discussions: [1, 2, 3, 4, 5].slice(0, done).map(noted) };
      const target = findDiscussion(soFar, "paper", `W${done + 1}`);
      const trust = { ...target, next: { lens: "trust", question: "How convincing is it?" } };
      const opening = discussPrompt(soFar, target, papers, "a").system;
      const judging = discussPrompt(soFar, trust, papers, "a").system;
      const angle = critiqueAngle(soFar, papers, `W${done + 1}`);
      // The question asked and the way it is judged use the same angle.
      expect(opening).toContain(angle.ask);
      expect(judging).toContain(angle.ask);
      return angle.id;
    });
    expect(new Set(asked).size).toBe(5);
  });
});
