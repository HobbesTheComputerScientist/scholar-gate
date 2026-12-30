import type {
  Discussion,
  DiscussionKind,
  DiscussionTurn,
  Paper,
  ProjectState,
} from "@/lib/db/types";

/**
 * Guided discussions: three "lenses" per idea, paper, or set of papers, in order. The app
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
  synthesis: [
    {
      id: "agree",
      label: "Where they agree",
      goal: "The student names a point that at least two of their papers share, and says which papers.",
    },
    {
      id: "differ",
      label: "Where they differ",
      goal: "The student names a way two papers differ (result, people studied, method, or measurement) and gives a possible reason for it.",
    },
    {
      id: "gap",
      label: "What's missing",
      goal: "The student names something none of these papers settles (a group, place, comparison, or cause) and why it matters for their question.",
    },
  ],
};

/**
 * What to question about each paper in turn, so five papers practise five
 * different kinds of doubt instead of "the sample was small" five times.
 */
export const CRITIQUE_ANGLES = [
  { id: "sample", focus: "who was studied, and who was left out", ask: "who was studied and how many, and who was left out" },
  { id: "measure", focus: "how things were measured", ask: "how the main thing was measured, and what that measurement could miss or get wrong" },
  { id: "confound", focus: "what else could explain the result", ask: "what else could have caused this result besides the explanation given" },
  { id: "cause", focus: "whether one thing really causes the other", ask: "whether the study shows that one thing causes the other or only that they go together, and how you can tell" },
  { id: "limits", focus: "who or where the result might not fit", ask: "how far the result can be stretched: which people, places, or times it might not hold for" },
] as const;

/** The angle for this paper: moves on with each paper already discussed. */
export function critiqueAngle(
  state: ProjectState,
  papers: Paper[],
  targetId: string,
): (typeof CRITIQUE_ANGLES)[number] {
  const before = discussedPapers(state, papers).filter((p) => p.externalId !== targetId).length;
  return CRITIQUE_ANGLES[before % CRITIQUE_ANGLES.length];
}

/** What the student said about their other papers at the same step. */
export function saidElsewhere(state: ProjectState, targetId: string, lens: string): string[] {
  return state.discussions
    .filter((row) => row.kind === "paper" && row.targetId !== targetId)
    .flatMap((row) => row.turns.filter((turn) => turn.lens === lens).map((turn) => turn.answer));
}

/** There is one synthesis per project, so its target never changes. */
export const SYNTHESIS_TARGET = "papers";

/** Every discussion opens the same way, so starting one is instant. */
export function openingQuestion(kind: DiscussionKind): { lens: string; question: string } {
  return OPENINGS[kind];
}

const OPENINGS: Record<DiscussionKind, { lens: string; question: string }> = {
  idea: {
    lens: "predict",
    question: "Before you look anything up: what do you think the answer is, and what makes you think so?",
  },
  paper: {
    lens: "claim",
    question: "In your own words, what did these researchers look at, and what did they find?",
  },
  synthesis: {
    lens: "agree",
    question: "Look across your notes. What is one thing at least two of your papers agree on, and which papers are they?",
  },
};

export function findDiscussion(
  state: ProjectState,
  kind: DiscussionKind,
  targetId: string,
): Discussion {
  const saved =
    kind === "synthesis"
      ? state.synthesis
      : state.discussions.find((d) => d.kind === kind && d.targetId === targetId);
  return saved ?? { kind, targetId, turns: [], next: openingQuestion(kind) };
}

export function isDiscussed(
  state: ProjectState,
  kind: DiscussionKind,
  targetId: string,
): boolean {
  return findDiscussion(state, kind, targetId).next === null;
}

/** The student has compared their papers with each other. */
export function isSynthesized(state: ProjectState): boolean {
  return isDiscussed(state, "synthesis", SYNTHESIS_TARGET);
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
  if (discussion.kind === "synthesis") return { ...state, synthesis: discussion };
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
