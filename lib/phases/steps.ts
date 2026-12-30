import type { Paper, ProjectState } from "@/lib/db/types";
import {
  canChooseQuestion,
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
  /** Part 2 waits for Part 1; the question waits for the papers. */
  locked: boolean;
  /** What is still missing (empty when done). */
  missing: string[];
};

const COPY: Record<StepId, { title: string; goal: string }> = {
  topic: { title: "Your topic", goal: "Say what you're curious about" },
  learn: { title: "Learn the basics", goal: "Work through five key ideas" },
  ideas: { title: "Question ideas", goal: "Write two, think one through" },
  quiz: { title: "Quiz", goal: "15 questions on your lesson" },
  papers: { title: "Find papers", goal: "Discuss five, then compare" },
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

  const canChoose = canChooseQuestion(state, papers, decisionCount);
  const missing: Record<StepId, string[]> = {
    topic: pick(part1, "interest", "background", "constraints"),
    learn: learned ? [] : ["Answer the question in each idea"],
    // Never reopen Part 1 for projects that already moved past it.
    ideas: unlocked ? [] : pick(part1, "candidates", "thinking"),
    quiz: pick(part1, "orient_check"),
    // A question chosen before comparing papers was asked for still counts.
    papers: pick(part2, "papers", "discussed", ...(canChoose ? [] : ["synthesis"])),
    question: pick(part2, "question", "novelty", "decision"),
    plan: part2
      .filter((c) => !c.passed && !(c.id === "synthesis" && canChoose))
      .map((c) => c.label),
  };

  return STEP_IDS.map((id, index) => {
    const part = index < 4 ? 1 : 2;
    const locked = part === 2 && (!unlocked || (id !== "papers" && !canChoose));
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
