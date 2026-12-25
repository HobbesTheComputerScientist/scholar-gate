import { describe, expect, it } from "vitest";

import { guardAi } from "@/lib/api/limit";

describe("guardAi", () => {
  it("limits bursts and days per person", () => {
    for (let i = 0; i < 15; i += 1) guardAi("a", 1000 + i);
    expect(() => guardAi("a", 1100)).toThrow(/break/);
    expect(() => guardAi("b", 1100)).not.toThrow();
    let at = 100_000;
    for (let i = 15; i < 150; i += 1) guardAi("a", (at += 5000));
    expect(() => guardAi("a", at + 5000)).toThrow(/tomorrow/);
    expect(() => guardAi("a", at + 25 * 3_600_000)).not.toThrow();
  });
});
