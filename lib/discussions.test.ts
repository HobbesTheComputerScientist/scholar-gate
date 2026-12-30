import { describe, expect, it } from "vitest";

import { emptyProjectState, type Effort } from "@/lib/db/types";
import {
  SYNTHESIS_TARGET,
  advanceDiscussion,
  answerFor,
  findDiscussion,
  isDiscussed,
  isSynthesized,
  saveDiscussion,
} from "@/lib/discussions";

const words = { followUp: "And?", nextQuestion: "Next?" };

function answer(efforts: Effort[]) {
  let discussion = findDiscussion(emptyProjectState(), "paper", "W1");
  for (const [i, effort] of efforts.entries()) {
    discussion = advanceDiscussion(
      discussion,
      { ...discussion.next!, answer: `answer ${i}`, feedback: "ok", effort },
      words,
    );
  }
  return discussion;
}

describe("discussions", () => {
  it("finishes after a solid answer to each part", () => {
    expect(answer(["solid", "solid"]).next?.lens).toBe("connect");
    const done = answer(["solid", "solid", "solid"]);
    expect(done.next).toBeNull();
    expect(isDiscussed(saveDiscussion(emptyProjectState(), done), "paper", "W1")).toBe(true);
  });

  it("never moves on for empty effort, and keeps only the latest try", () => {
    const stuck = answer(["none", "none", "none", "none"]);
    expect(stuck.next).toEqual({ lens: "claim", question: "And?" });
    expect(stuck.turns).toHaveLength(1);
    expect(answerFor(stuck, "claim")).toBeNull();
  });

  it("gives a partial answer one follow-up, then moves on", () => {
    expect(answer(["some"]).next?.lens).toBe("claim");
    const moved = answer(["some", "some"]);
    expect(moved.next?.lens).toBe("trust");
    expect(answerFor(moved, "claim")).toBe("answer 1");
    // The follow-up can't trap someone who already made a real attempt.
    const shrug = answer(["some", "none"]);
    expect(shrug.next?.lens).toBe("trust");
    expect(answerFor(shrug, "claim")).toBe("answer 0");
  });

  it("keeps the comparison of papers apart from the other discussions", () => {
    const state = emptyProjectState();
    const start = findDiscussion(state, "synthesis", SYNTHESIS_TARGET);
    expect(start.next?.lens).toBe("agree");
    const saved = saveDiscussion(state, { ...start, next: null });
    expect(saved.discussions).toEqual([]);
    expect(isSynthesized(state)).toBe(false);
    expect(isSynthesized(saved)).toBe(true);
  });
});
