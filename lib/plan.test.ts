import { describe, expect, it } from "vitest";

import { emptyProjectState, type Paper } from "@/lib/db/types";
import { buildPlan } from "@/lib/plan";

const paper: Paper = {
  id: "p", userId: "u", projectId: "x", source: "openalex", externalId: "W1",
  title: "Sleep and memory.", authors: ["Ann Lee", "Bo Diaz"], year: 2020,
  abstract: null, url: null, citationCount: 1, stance: "conflicting",
  doi: "10.1/x", publicationYear: 2020, openAccessUrl: null, createdAt: "",
};

describe("buildPlan", () => {
  it("contains the student's own words and real references only", () => {
    const plan = buildPlan(
      {
        id: "x", userId: "u", name: "Sleep project", createdAt: "", updatedAt: "",
        state: {
          ...emptyProjectState(),
          chosenQuestion: "Do naps help recall?",
          candidateQuestions: [
            { id: "1", text: "Do naps help recall?", notes: "" },
            { id: "2", text: "Does caffeine hurt sleep?", notes: "" },
          ],
          synthesis: {
            kind: "synthesis",
            targetId: "papers",
            next: null,
            turns: [
              { lens: "gap", question: "q", answer: "Nobody tested homework", feedback: "f", effort: "solid" },
            ],
          },
          discussions: [
            {
              kind: "paper",
              targetId: "W1",
              next: null,
              turns: [
                { lens: "claim", question: "q", answer: "Sleep helps\n\nmemory", feedback: "f", effort: "solid" },
              ],
            },
          ],
        },
      },
      [paper],
      [{ id: "d", userId: "u", projectId: "x", summary: "s", rationale: "I nap daily.", createdAt: "" }],
    );
    expect(plan).toContain("## My research question\n\nDo naps help recall?");
    expect(plan).toContain("Ann Lee, Bo Diaz (2020). Sleep and memory. https://doi.org/10.1/x");
    expect(plan).toContain("  - **What it says:** Sleep helps memory");
    expect(plan).toContain("## How my papers fit together\n\n- **What's missing:** Nobody tested homework");
    expect(plan).toContain("I nap daily.");
    expect(plan).toContain("- Does caffeine hurt sleep?");
    expect(plan.match(/Do naps help recall\?/g)).toHaveLength(1);
    expect(plan).not.toContain("My limits");
    // One answer each, so there is no change to show.
    expect(plan).not.toContain("How my thinking changed");
    expect(plan).toMatch(/## How I used AI\n\nI used Research Coach, an AI tutor/);
  });

  it("shows a first answer next to the better one that followed it", () => {
    const turn = (answer: string, effort: "none" | "some" | "solid") => ({
      lens: "trust", question: "q", answer, feedback: "COACH WORDS", effort,
    });
    const plan = buildPlan(
      {
        id: "x", userId: "u", name: "Sleep project", createdAt: "", updatedAt: "",
        state: {
          ...emptyProjectState(),
          discussions: [
            {
              kind: "paper", targetId: "W1", next: null,
              turns: [turn("idk", "none"), turn("It was small.", "some"), turn("They slept in a lab, not at home.", "solid")],
            },
            // A paper that was removed leaves nothing behind.
            { kind: "paper", targetId: "GONE", next: null, turns: [turn("a", "some"), turn("b", "solid")] },
          ],
        },
      },
      [paper],
      [],
    );
    expect(plan).toContain(
      "## How my thinking changed\n\n- *Sleep and memory.* (How convincing it is)\n  - **First I wrote:** It was small.\n  - **After a question from the coach:** They slept in a lab, not at home.",
    );
    expect(plan).not.toMatch(/idk|COACH WORDS|GONE/);
  });
});
