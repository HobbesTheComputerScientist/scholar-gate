import { describe, expect, it } from "vitest";

import { SYNTHESIS_TARGET } from "@/lib/discussions";
import {
  canEnterFindQuestion,
  canSynthesize,
  evaluateFindQuestionGates,
  evaluateOrientGates,
  isInterestSpecific,
} from "@/lib/phases/gates";
import { currentStep, getSteps } from "@/lib/phases/steps";
import { applyStudentEdit, applySuggestion } from "@/lib/patches/apply";
import { emptyProjectState, type Discussion, type Paper } from "@/lib/db/types";

const finished = (kind: Discussion["kind"], targetId: string): Discussion => ({
  kind,
  targetId,
  turns: [],
  next: null,
});

describe("phase gates", () => {
  it("rejects generic interests", () => {
    for (const broad of ["AI", "sleep", "Climate change", "photosynthesis"]) {
      expect(isInterestSpecific(broad)).toBe(false);
    }
    expect(isInterestSpecific("sleep in teens")).toBe(true);
    expect(
      isInterestSpecific("contrastive pretraining for clinical notes"),
    ).toBe(true);
  });

  it("unlocks phase 2 only when orient criteria pass", () => {
    const incomplete = emptyProjectState();
    expect(canEnterFindQuestion(incomplete)).toBe(false);
    expect(evaluateOrientGates(incomplete).some((c) => !c.passed)).toBe(true);

    const ready = {
      ...emptyProjectState(),
      interest: "graph sparsification for GNN explanation",
      background: "I took an ML course and implemented GCN homework.",
      constraints: ["6 weeks, laptop only"],
      candidateQuestions: [
        { id: "1", text: "Does sparsification preserve fidelity?", notes: "" },
        { id: "2", text: "Can we bound explanation stability?", notes: "" },
      ],
      discussions: [finished("idea", "2")],
    };
    // Everything filled in but the comprehension check not yet passed.
    expect(canEnterFindQuestion(ready)).toBe(false);
    expect(
      evaluateOrientGates(ready).find((c) => !c.passed)?.id,
    ).toBe("orient_check");

    const checked = {
      ...ready,
      milestones: { ...ready.milestones, orient_check: "complete" as const },
    };
    expect(canEnterFindQuestion(checked)).toBe(true);
  });

  it("opens Part 2 whichever Part 1 item is finished last", () => {
    const quizFirst = {
      ...emptyProjectState(),
      interest: "sleep and memory in teens",
      discussions: [finished("idea", "1")],
      background: "I took biology.",
      milestones: {
        ...emptyProjectState().milestones,
        orient_check: "complete" as const,
      },
    };
    const almost = applyStudentEdit(quizFirst, { constraints: ["4 weeks"] });
    expect(almost.phase).toBe("orient");
    const steps = getSteps(almost, [], 0);
    expect(currentStep(steps)).toBe("ideas");
    expect(steps.find((s) => s.id === "papers")?.locked).toBe(true);

    const done = applyStudentEdit(almost, {
      candidateQuestions: [
        { id: "1", text: "Do naps help recall?", notes: "" },
        { id: "2", text: "Does screen time cut sleep?", notes: "" },
      ],
    });
    expect(done.phase).toBe("find_question");
    expect(currentStep(getSteps(done, [], 0))).toBe("papers");
  });

  it("adds a coach suggestion without dropping newer questions", () => {
    const mine = {
      ...emptyProjectState(),
      candidateQuestions: [
        { id: "1", text: "Do naps help recall?", notes: "" },
        { id: "2", text: "Added after the suggestion", notes: "" },
      ],
    };
    const next = applySuggestion(mine, {
      candidateQuestions: [
        { id: "1", text: "do naps help recall?", notes: "" },
        { id: "1", text: "Does caffeine cut sleep?", notes: "" },
      ],
    });
    expect(next.candidateQuestions.map((q) => q.text)).toEqual([
      "Do naps help recall?",
      "Added after the suggestion",
      "Does caffeine cut sleep?",
    ]);
    expect(new Set(next.candidateQuestions.map((q) => q.id)).size).toBe(3);
  });

  it("does not let a student edit unlock Part 2 directly", () => {
    expect(() =>
      applyStudentEdit(emptyProjectState(), { phase: "find_question" }),
    ).toThrow();
  });

  it("requires five discussed and compared papers before a question can be chosen", () => {
    const state = {
      ...emptyProjectState(),
      phase: "find_question" as const,
      chosenQuestion: "How does X affect Y in setting Z for undergrads?",
      noveltyClaim: "Prior work studies X but not under noisy labels.",
    };
    const papers = Array.from({ length: 5 }, (_, index) => ({
      id: `p${index}`,
      userId: "u",
      projectId: "pr",
      source: "semantic_scholar" as const,
      externalId: `${index}`,
      title: `Paper ${index}`,
      authors: ["A"],
      year: 2020,
      abstract: null,
      url: null,
      citationCount: null,
      stance: "neutral" as const,
      doi: null,
      publicationYear: 2020,
      openAccessUrl: null,
      createdAt: new Date().toISOString(),
    })) satisfies Paper[];

    const open = (s: typeof state, p: Paper[], decisions = 0) =>
      getSteps(s, p, decisions).find((step) => step.id === "question")?.locked === false;
    const discussed = {
      ...state,
      chosenQuestion: null,
      discussions: papers.map((paper) => finished("paper", paper.externalId)),
      synthesis: finished("synthesis", SYNTHESIS_TARGET),
    } as unknown as typeof state;
    // Discussing them one by one is not enough: they must be compared.
    expect(open({ ...discussed, synthesis: null }, papers)).toBe(false);
    expect(canSynthesize({ ...discussed, synthesis: null }, papers)).toBe(true);
    expect(canSynthesize(discussed, papers.slice(1))).toBe(false);
    expect(open({ ...discussed, discussions: discussed.discussions.slice(1) }, papers)).toBe(false);
    expect(open(discussed, papers.slice(1))).toBe(false);
    expect(open(discussed, papers)).toBe(true);
    // Projects finished before this rule existed are not locked out.
    expect(open(state, [], 1)).toBe(true);
    const older = { ...state, discussions: discussed.discussions };
    expect(getSteps(older, papers, 1).filter((step) => step.part === 2).every((step) => step.done)).toBe(true);
    Object.assign(state, { discussions: discussed.discussions, synthesis: discussed.synthesis });

    expect(
      evaluateFindQuestionGates(state, papers, 0).find((c) => c.id === "decision")
        ?.passed,
    ).toBe(false);
    expect(
      evaluateFindQuestionGates(state, papers, 1).every((c) => c.passed),
    ).toBe(true);
  });
});
