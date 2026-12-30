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
