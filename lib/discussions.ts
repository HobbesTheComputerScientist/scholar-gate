import type {
  Discussion,
  DiscussionKind,
  DiscussionTurn,
  Paper,
  ProjectState,
} from "@/lib/db/types";

/**
 * Guided discussions: three "lenses" per idea or paper, in order. The app
 * decides when to move on; the model only judges answers and words questions.
 */

export type Lens = {
  id: string;
  /** Short label shown to the student. */
  label: string;
  /** What good thinking looks like here; given to the model. */
  goal: string;
};

export const LENSES: Record<DiscussionKind, Lens[]> = {
  idea: [
    {
      id: "predict",
      label: "Your prediction",
      goal: "The student predicts an answer and gives a reason (a mechanism or an observation), not just a guess.",
    },
    {
      id: "alternative",
      label: "Other explanations",
      goal: "The student names something else that could cause the same result, or an assumption hidden in their question.",
    },
    {
      id: "test",
      label: "How you'd know",
      goal: "The student says what they would compare or measure, in whom, and what result would show their prediction is WRONG.",
    },
  ],
  paper: [
    {
      id: "claim",
      label: "What it says",
      goal: "The student explains in their own words what was studied and what was found, matching the abstract.",
    },
    {
      id: "trust",
      label: "How convincing it is",
      goal: "The student judges the evidence: who or what was studied, how it was measured, what could make the result misleading, or who it might not apply to.",
    },
    {
      id: "connect",
      label: "What it means for you",
      goal: "The student connects it to their own question: what it answers, what it leaves open, or how it agrees or clashes with another paper they saved.",
    },
  ],
};

/** Every discussion opens the same way, so starting one is instant. */
export function openingQuestion(kind: DiscussionKind): { lens: string; question: string } {
  return kind === "idea"
    ? {
        lens: "predict",
        question: "Before you look anything up: what do you think the answer is, and what makes you think so?",
      }
    : {
        lens: "claim",
        question: "In your own words, what did these researchers look at, and what did they find?",
      };
}

export function findDiscussion(
  state: ProjectState,
  kind: DiscussionKind,
  targetId: string,
): Discussion {
  return (
    state.discussions.find((d) => d.kind === kind && d.targetId === targetId) ?? {
      kind,
      targetId,
      turns: [],
      next: openingQuestion(kind),
    }
  );
}

export function isDiscussed(
  state: ProjectState,
  kind: DiscussionKind,
  targetId: string,
): boolean {
  return findDiscussion(state, kind, targetId).next === null;
}

export function discussedPapers(state: ProjectState, papers: Paper[]): Paper[] {
  return papers.filter((paper) => isDiscussed(state, "paper", paper.externalId));
}

/** What the student said through one lens (their latest answer). */
export function answerFor(discussion: Discussion, lens: string): string | null {
  return (
    discussion.turns.findLast((turn) => turn.lens === lens && turn.effort !== "none")
      ?.answer ?? null
  );
}

/**
 * Adds an answered turn and picks what comes next. Empty effort alone never
 * moves on. A partial answer gets one follow-up; whatever the student makes of
 * it, they then move on, so a real attempt can never get stuck.
 */
export function advanceDiscussion(
  discussion: Discussion,
  turn: DiscussionTurn,
  words: { followUp: string; nextQuestion: string },
): Discussion {
  const lenses = LENSES[discussion.kind];
  // A retry replaces the empty answer before it.
  const turns = [
    ...discussion.turns.filter((t) => !(t.lens === turn.lens && t.effort === "none")),
    turn,
  ];
  const triedBefore = discussion.turns.some((t) => t.lens === turn.lens && t.effort !== "none");
  if (turn.effort !== "solid" && !triedBefore) {
    return { ...discussion, turns, next: { lens: turn.lens, question: words.followUp } };
  }
  const next = lenses[lenses.findIndex((lens) => lens.id === turn.lens) + 1];
  return {
    ...discussion,
    turns,
    next: next ? { lens: next.id, question: words.nextQuestion } : null,
  };
}

export function saveDiscussion(state: ProjectState, discussion: Discussion): ProjectState {
  return {
    ...state,
    discussions: [
      ...state.discussions.filter(
        (d) => !(d.kind === discussion.kind && d.targetId === discussion.targetId),
      ),
      discussion,
    ],
  };
}
