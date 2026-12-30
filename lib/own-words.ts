/**
 * Is this the student's own writing? Plain word matching, no AI, so it is
 * instant, free, and gives the same answer every time.
 */

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/['’]/g, "")
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/** This many words in a row in the same order is copying, not coincidence. */
const RUN = 6;
const MIN_WORDS = 8;

function runsIn(texts: string[]): Set<string> {
  const runs = new Set<string>();
  for (const text of texts) {
    const list = words(text);
    for (let i = 0; i + RUN <= list.length; i += 1) runs.add(list.slice(i, i + RUN).join(" "));
  }
  return runs;
}

/** Share of the answer's words that sit inside a copied run, from 0 to 1. */
export function copiedShare(answer: string, sources: string[], own: string[] = []): number {
  const list = words(answer);
  if (list.length < MIN_WORDS) return 0;
  const source = runsIn(sources);
  // The coach often quotes students back to themselves; that stays theirs.
  const theirs = runsIn(own);
  const copied = new Array<boolean>(list.length).fill(false);
  for (let i = 0; i + RUN <= list.length; i += 1) {
    const run = list.slice(i, i + RUN).join(" ");
    if (source.has(run) && !theirs.has(run)) copied.fill(true, i, i + RUN);
  }
  return copied.filter(Boolean).length / list.length;
}

/** Mostly pasted. Quoting a phrase inside your own sentence is fine. */
export function isCopied(answer: string, sources: string[], own: string[] = []): boolean {
  return copiedShare(answer, sources, own) > 0.6;
}

/** The same answer again, whatever its length, spelling, or punctuation. */
export function isRepeat(answer: string, earlier: string[]): boolean {
  const same = words(answer).join(" ");
  return earlier.some((text) => words(text).join(" ") === same) || isCopied(answer, earlier);
}

/** Loose word forms: "napping", "naps", and "nap" all count as the same word. */
const stem = (word: string) => word.replace(/(?:ing|ed|es|s)$/, "").slice(0, 5);
const SMALL = new Set(
  "a an and are as at be but by can could do does did for from has have how i if in into is it its me my of on or our so than that the their them there they this to was we were what when where which who why will with would you your not no".split(" "),
);
const ideas = (text: string) => words(text).filter((word) => !SMALL.has(word)).map(stem);

/** True if the words that carry the meaning came from the student. */
export function isTheirs(text: string, mine: string[]): boolean {
  const list = ideas(text);
  if (list.length === 0) return false;
  const known = new Set(ideas(mine.join(" ")));
  return list.filter((word) => known.has(word)).length / list.length >= 0.6;
}

const TEXT_FIELDS = ["chosenQuestion", "noveltyClaim", "rationale"];
const LIST_FIELDS = ["studentTakeaways", "identifiedGaps", "conflictingEvidenceNotes", "openQuestions"];

/**
 * A coach suggestion with everything the student never said taken out, so a
 * "Save" button can't put the coach's thinking in the student's plan.
 */
export function keepOwnWords(
  payload: Record<string, unknown>,
  mine: string[],
  /** Question ideas already in the project: not worth offering again. */
  saved: string[] = [],
): { payload: Record<string, unknown>; dropped: number } {
  const kept = { ...payload };
  let dropped = 0;
  const theirs = (value: unknown): value is string =>
    typeof value === "string" && isTheirs(value, mine);
  for (const field of TEXT_FIELDS) {
    if (typeof kept[field] === "string" && !theirs(kept[field])) {
      delete kept[field];
      dropped += 1;
    }
  }
  for (const field of LIST_FIELDS) {
    const list = kept[field];
    if (!Array.isArray(list)) continue;
    const own = list.filter(theirs);
    dropped += list.length - own.length;
    if (own.length) kept[field] = own;
    else delete kept[field];
  }
  if (Array.isArray(kept.candidateQuestions)) {
    const list = (kept.candidateQuestions as { text: string; notes: string }[]).filter(
      (idea) => !saved.includes(idea.text),
    );
    const own = list
      .filter((idea) => theirs(idea.text))
      .map((idea) => ({ ...idea, notes: theirs(idea.notes) ? idea.notes : "" }));
    dropped += list.length - own.length;
    if (own.length) kept.candidateQuestions = own;
    else delete kept.candidateQuestions;
  }
  return { payload: kept, dropped };
}
