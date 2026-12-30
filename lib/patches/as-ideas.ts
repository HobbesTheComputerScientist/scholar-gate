type Suggestion = Record<string, unknown> & {
  chosenQuestion?: string | null;
  noveltyClaim?: string | null;
};

/**
 * A question or gap the coach offers to save goes in as an idea to come back
 * to. Choosing happens only in the question step, once the reading is done.
 */
export function asIdeas(payload: Suggestion): Record<string, unknown> {
  const { chosenQuestion, noveltyClaim, ...rest } = payload;
  const next: Record<string, unknown> = { ...rest };
  if (chosenQuestion?.trim()) {
    const ideas = (rest.candidateQuestions ?? []) as unknown[];
    next.candidateQuestions = [...ideas, { id: "chosen", text: chosenQuestion.trim(), notes: "" }];
  }
  if (noveltyClaim?.trim()) {
    next.identifiedGaps = [...((rest.identifiedGaps ?? []) as string[]), noveltyClaim.trim()];
  }
  return next;
}
