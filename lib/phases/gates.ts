import type { Paper, ProjectState } from "@/lib/db/types";
import { discussedPapers, isDiscussed, isSynthesized } from "@/lib/discussions";

export type GateCheck = {
  id: string;
  label: string;
  passed: boolean;
};

const GENERIC_INTERESTS = new Set([
  "ai", "ml", "machine learning", "artificial intelligence", "cs",
  "computer science", "research", "deep learning", "science", "biology",
  "chemistry", "physics", "history", "psychology", "math", "medicine",
  "sports", "music", "art", "technology", "space", "health", "economics",
  "climate change", "social media", "the environment", "mental health",
  "video games", "sleep", "food", "animals",
]);

/** A topic someone could teach a lesson on: not one word, not a whole field. */
export function isInterestSpecific(interest: string): boolean {
  const topic = interest.trim().toLowerCase().replace(/[.!?]+$/, "");
  return topic.length >= 8 && topic.includes(" ") && !GENERIC_INTERESTS.has(topic);
}

export function evaluateOrientGates(state: ProjectState): GateCheck[] {
  return [
    {
      id: "interest",
      label: "Pick a specific topic",
      passed: isInterestSpecific(state.interest),
    },
    {
      id: "background",
      label: "Say what you already know",
      passed: state.background.trim().length >= 3,
    },
    {
      id: "constraints",
      label: "Add at least one limit, like time or equipment",
      passed: state.constraints.some((item) => item.trim().length > 0),
    },
    {
      id: "candidates",
      label: "Write two question ideas",
      passed:
        state.candidateQuestions.filter((q) => q.text.trim().length > 0)
          .length >= 2,
    },
    {
      id: "thinking",
      label: "Think one idea through with your coach",
      passed: state.candidateQuestions.some((q) => isDiscussed(state, "idea", q.id)),
    },
    {
      id: "orient_check",
      label: "Pass the quiz",
      // Set only by the server after a passing quiz.
      passed: state.milestones.orient_check === "complete",
    },
  ];
}

export const PAPERS_NEEDED = 5;

export function evaluateFindQuestionGates(
  state: ProjectState,
  papers: Paper[],
  decisionCount: number,
): GateCheck[] {
  return [
    {
      id: "papers",
      label: `Save ${PAPERS_NEEDED} papers`,
      passed: papers.length >= PAPERS_NEEDED,
    },
    {
      id: "discussed",
      label: `Discuss ${PAPERS_NEEDED} papers with your coach`,
      passed: discussedPapers(state, papers).length >= PAPERS_NEEDED,
    },
    {
      id: "synthesis",
      label: "Compare your papers with each other",
      passed: isSynthesized(state),
    },
    {
      id: "question",
      label: "Choose your research question",
      passed: (state.chosenQuestion ?? "").trim().length >= 20,
    },
    {
      id: "novelty",
      label: "Say what's still unknown (your gap)",
      passed: (state.noveltyClaim ?? "").trim().length >= 20,
    },
    {
      id: "decision",
      label: "Explain why you picked it",
      passed: decisionCount >= 1,
    },
  ];
}

/**
 * The question step opens after the reading is done. Projects that chose a
 * question before this rule existed keep their access.
 */
export function canChooseQuestion(
  state: ProjectState,
  papers: Paper[],
  decisionCount: number,
): boolean {
  const checks = evaluateFindQuestionGates(state, papers, decisionCount);
  const passed = (...ids: string[]) =>
    checks.every((check) => check.passed || !ids.includes(check.id));
  return passed("papers", "discussed", "synthesis") || passed("question", "novelty", "decision");
}

/** Comparing papers only makes sense once each one has been discussed. */
export function canSynthesize(state: ProjectState, papers: Paper[]): boolean {
  return discussedPapers(state, papers).length >= PAPERS_NEEDED;
}

export function canEnterFindQuestion(state: ProjectState): boolean {
  return evaluateOrientGates(state).every((check) => check.passed);
}

/**
 * Opens Part 2 as soon as every Part 1 item is done, whatever order they were
 * done in. Only the server calls this, and it never moves a project back.
 */
export function withUnlockedPhase(state: ProjectState): ProjectState {
  return state.phase === "orient" && canEnterFindQuestion(state)
    ? { ...state, phase: "find_question" }
    : state;
}
