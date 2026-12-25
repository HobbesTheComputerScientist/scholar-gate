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
    expect(plan).toContain("I nap daily.");
    expect(plan).toContain("- Does caffeine hurt sleep?");
    expect(plan.match(/Do naps help recall\?/g)).toHaveLength(1);
    expect(plan).not.toContain("My limits");
  });
});
