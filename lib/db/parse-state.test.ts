import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { parseProjectState } from "@/lib/db/schema";
import { emptyProjectState } from "@/lib/db/types";

const idea = { id: "1", text: "Do naps help recall?", notes: "" };

describe("parseProjectState", () => {
  beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it("keeps the student's work when one part can't be read", () => {
    const state = parseProjectState({
      ...emptyProjectState(),
      interest: "sleep and memory in teens",
      candidateQuestions: [idea, { id: 2 }],
      discussions: [
        { kind: "from-a-newer-version", targetId: "x", turns: [], next: null },
        { kind: "idea", targetId: "1", turns: [], next: null },
      ],
      phase: "something-new",
    });
    expect(state.interest).toBe("sleep and memory in teens");
    expect(state.candidateQuestions).toEqual([idea]);
    expect(state.discussions).toHaveLength(1);
    expect(state.phase).toBe("orient");
  });

  it("logs which parts were skipped, never what was in them", () => {
    parseProjectState({ ...emptyProjectState(), background: { secret: "my diary" } });
    const logged = vi.mocked(console.warn).mock.calls.flat().join(" ");
    expect(logged).toContain("background");
    expect(logged).not.toContain("diary");
  });

  it("starts empty only when there is nothing to read", () => {
    for (const nothing of [null, "text", [], {}]) {
      expect(parseProjectState(nothing)).toEqual(emptyProjectState());
    }
  });
});
