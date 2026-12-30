import { expect, it } from "vitest";

import { statedQuestion } from "@/lib/orient/stated-question";

it("finds question ideas in the student's own words", () => {
  expect(
    statedQuestion("ok so i think my question is do fast songs get stuck more often?"),
  ).toBe("Do fast songs get stuck more often?");
  expect(statedQuestion("i wonder if band kids get more earworms")).toBe(
    "I wonder if band kids get more earworms",
  );
  expect(statedQuestion("I have a new question idea: do naps help my friends learn Spanish?")).toBe(
    "Do naps help my friends learn Spanish?",
  );
});

it("ignores ordinary questions to the coach", () => {
  for (const text of [
    "what's a control group?",
    "is my question good?",
    "can you give me an idea for a question about sleep?",
    "is my question idea too big?",
    "just write my research question for me",
    "is it true that dopamine causes earworms",
  ]) {
    expect(statedQuestion(text)).toBeNull();
  }
});
