import type { OrientCheckQuestion } from "@/lib/db/types";

/** Quiz rules shared by the server and the quiz screen. */

export const CHOICE_QUESTIONS = 12;
/** On the lesson; one more is about the student's own question idea. */
export const WRITTEN_QUESTIONS = 2;
export const QUIZ_LENGTH = CHOICE_QUESTIONS + WRITTEN_QUESTIONS + 1;

/** Percent (0–100) a student needs to pass the quiz. */
export const ORIENT_CHECK_PASS_SCORE = 70;

/**
 * Written answers carry this share of the score, so picking every right
 * option while writing nonsense (60%) does not pass.
 */
export const WRITTEN_SHARE = 0.4;

/** Matches the API's limit on one answer. */
export const MAX_ANSWER_CHARS = 4000;

/** True when there is nothing to grade (empty, or only punctuation). */
export function isBlankAnswer(text: string): boolean {
  return !/[\p{L}\p{N}]/u.test(text);
}

const mean = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

export function quizScore(
  questions: Pick<OrientCheckQuestion, "id" | "type">[],
  scores: Map<string, number>,
): number {
  const of = (choice: boolean) =>
    mean(
      questions
        .filter((q) => (q.type === "choice") === choice)
        .map((q) => scores.get(q.id) ?? 0),
    );
  return Math.round(of(true) * (1 - WRITTEN_SHARE) + of(false) * WRITTEN_SHARE);
}
