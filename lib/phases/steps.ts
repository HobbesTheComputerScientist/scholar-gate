import type { Paper, ProjectState } from "@/lib/db/types";
import {
  evaluateFindQuestionGates,
  evaluateOrientGates,
  type GateCheck,
} from "@/lib/phases/gates";

export const STEP_IDS = [
  "topic",
  "learn",
  "ideas",
  "quiz",
  "papers",
  "question",
  "plan",
] as const;
export type StepId = (typeof STEP_IDS)[number];

export type Step = {
  id: StepId;
  part: 1 | 2;
  title: string;
  /** What to do here, in one line. */
  goal: string;
  done: boolean;
  /** Part 2 steps stay locked until Part 1 is finished. */
  locked: boolean;
  /** What is still missing (empty when done). */
  missing: string[];
};

const COPY: Record<StepId, { title: string; goal: string }> = {
  topic: { title: "Your topic", goal: "Say what you're curious about" },
  learn: { title: "Learn the basics", goal: "Understand the key ideas" },
  ideas: { title: "Question ideas", goal: "Write two things you wonder" },
  quiz: { title: "Quick quiz", goal: "Show what you've learned" },
  papers: { title: "Find papers", goal: "Save three real studies" },
  question: { title: "Your question", goal: "Pick one and defend it" },
  plan: { title: "Your plan", goal: "Download and share it" },
};

/** Every step with its progress. Pure: used by the UI and the coach prompt. */
export function getSteps(
  state: ProjectState,
  papers: Paper[],
  decisionCount: number,
): Step[] {
  const part1 = evaluateOrientGates(state);
  const part2 = evaluateFindQuestionGates(state, papers, decisionCount);
  const unlocked = state.phase === "find_question";
  const pick = (checks: GateCheck[], ...ids: string[]) =>
    checks.filter((c) => ids.includes(c.id) && !c.passed).map((c) => c.label);

  const quizPassed = state.milestones.orient_check === "complete";
  const learned =
    quizPassed ||
    (state.keyConcepts.length > 0 &&
      state.keyConcepts.every((concept) => concept.understood));

  const missing: Record<StepId, string[]> = {
    topic: pick(part1, "interest", "background", "constraints"),
    learn: learned ? [] : ["Go through each key idea"],
    ideas: pick(part1, "candidates"),
    quiz: pick(part1, "orient_check"),
    papers: pick(part2, "papers"),
    question: pick(part2, "question", "novelty", "decision"),
    plan: part2.filter((c) => !c.passed).map((c) => c.label),
  };

  return STEP_IDS.map((id, index) => {
    const part = index < 4 ? 1 : 2;
    const locked = part === 2 && !unlocked;
    return {
      id,
      part,
      ...COPY[id],
      done: !locked && missing[id].length === 0,
      locked,
      missing: missing[id],
    };
  });
}

/** The first unfinished step, or the plan when everything is done. */
export function currentStep(steps: Step[]): StepId {
  return steps.find((step) => !step.done && !step.locked)?.id ?? "plan";
}
