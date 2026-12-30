import { describe, expect, it } from "vitest";

import { withoutRewrites } from "@/lib/ai/study-aids";

const MINE = "Do naps help students remember words?";

describe("question feedback", () => {
  it("cuts a question the AI worded for them", () => {
    const text =
      'It is a bit broad. Try "How does a 20-minute nap affect word recall in ninth graders?" instead. Who would you ask?';
    expect(withoutRewrites(text, MINE)).toBe("It is a bit broad. Who would you ask?");
  });

  it("never leaves an empty comment", () => {
    expect(withoutRewrites("“What is the effect of naps on recall in teens after school?”", MINE)).toMatch(/compare/);
  });

  it("leaves honest feedback and their own words alone", () => {
    const text = `You ask "${MINE}" but don't say compared to what. How long is a nap?`;
    expect(withoutRewrites(text, MINE)).toBe(text);
    expect(withoutRewrites("The word \"help\" could mean speed or accuracy. Which one?", MINE)).toContain("Which one?");
  });
});
