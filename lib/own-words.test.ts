import { describe, expect, it } from "vitest";

import { isCopied, keepOwnWords } from "@/lib/own-words";

const ABSTRACT =
  "We tested 60 high school students. Those who napped for 60 minutes recalled more word pairs than those who stayed awake, suggesting that daytime sleep supports memory.";

describe("own words", () => {
  it("spots a pasted summary, even with small edits", () => {
    expect(isCopied(ABSTRACT, [ABSTRACT])).toBe(true);
    expect(
      isCopied("They found those who napped for 60 minutes recalled more word pairs than those who stayed awake!", [ABSTRACT]),
    ).toBe(true);
  });

  it("accepts a retelling, a short answer, and a quoted phrase", () => {
    expect(isCopied("Teens who took an hour nap remembered more pairs of words than teens who didn't sleep.", [ABSTRACT])).toBe(false);
    expect(isCopied("napped for 60 minutes recalled more", [ABSTRACT])).toBe(false);
    expect(
      isCopied(
        'It says naps "recalled more word pairs than those who stayed awake" but I think 60 kids from one school is too few to be sure about everyone.',
        [ABSTRACT],
      ),
    ).toBe(false);
  });

  it("lets students reuse their own words after the coach quotes them", () => {
    const mine = "does a short nap after school help my classmates remember spanish words";
    const coach = `You wrote: "${mine}". What would you measure?`;
    expect(isCopied(mine, [coach])).toBe(true);
    expect(isCopied(mine, [coach], [mine])).toBe(false);
  });
});

describe("coach suggestions", () => {
  const mine = ["I wonder if taking a nap after school helps my friends remember Spanish words"];

  it("keeps an idea the student said, even lightly reworded", () => {
    const { payload, dropped } = keepOwnWords(
      { candidateQuestions: [{ id: "1", text: "Does napping after school help my friends remember Spanish words?", notes: "Focus on REM consolidation" }] },
      mine,
    );
    expect(dropped).toBe(0);
    expect(payload.candidateQuestions).toEqual([
      { id: "1", text: "Does napping after school help my friends remember Spanish words?", notes: "" },
    ]);
  });

  it("drops a question, gap, or takeaway the coach came up with", () => {
    const { payload, dropped } = keepOwnWords(
      {
        chosenQuestion: "To what extent does slow-wave activity during afternoon sleep predict lexical retention in adolescents?",
        noveltyClaim: "Existing laboratory studies overlook naturalistic settings and younger populations.",
        studentTakeaways: ["Sleep spindles consolidate declarative memory", "A nap helps friends remember words"],
      },
      mine,
    );
    expect(payload).toEqual({ studentTakeaways: ["A nap helps friends remember words"] });
    expect(dropped).toBe(3);
  });
});
