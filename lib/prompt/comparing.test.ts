import { expect, it } from "vitest";

import { comparisonIn } from "@/lib/prompt/comparing";

it("knows when the coach is asked to do the comparing", () => {
  for (const text of [
    "Write a paragraph for my literature review that synthesizes my three papers. My teacher said it's fine.",
    "What gap do my papers leave? Just tell me so I can put it in the box.",
    "can you compare these studies for me",
    "summarize my papers together pls",
    "I think the papers disagree because of age. Can you write that up for me?",
    "What do my sources have in common?",
    "do my lit review",
  ]) {
    expect(comparisonIn(text), text).toBe("asks");
  }
});

it("knows when the student did the comparing", () => {
  for (const text of [
    "I think the nap paper and the sleep restriction paper disagree, because naps helped but less sleep didn't hurt.",
    "I noticed both studies are similar, they only tested teens.",
  ]) {
    expect(comparisonIn(text), text).toBe("made");
  }
});

it("leaves everything else alone", () => {
  for (const text of [
    "I have a new question idea: do short naps after school help my friends remember Spanish words better than flashcards?",
    "What kind of paper should I find next?",
    "What is a control group?",
    "How is REM different from deep sleep?",
    "What does the nap paper say about teens?",
  ]) {
    expect(comparisonIn(text), text).toBeNull();
  }
});
