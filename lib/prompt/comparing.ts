/** Words about putting papers together, and words that ask someone else to do it. */
const ABOUT_PAPERS = /\b(papers?|stud(y|ies)|sources?|articles?|literature|research)\b/i;
const TOGETHER =
  /\b(summar\w*|synthes\w*|combin\w*|compar\w*|overview|lit(erature)? review|gaps?|missing|in common|agree|disagree|conflict\w*|contradict\w*|differ\w*|similar\w*)\b/i;
const ASKS_COACH =
  /\b(write|tell|give|make|list|outline|summari[sz]e|synthesi[sz]e|combine|compare|find|explain|do) (me|my|it|the|a|an|this|that|these|all|what|how|out)\b|\b(can|could|would|will) you\b|\bplease\b|\b(what|where|which|how)\b[^.?!]*\?/i;
const OWN_VIEW = /\bI (think|thought|noticed|believe|see|saw|found|feel)\b|\bbecause\b/i;

/**
 * "asks": wants the coach to compare their papers or name the gap.
 * "made": has compared them already and is sharing it.
 */
export function comparisonIn(message: string): "asks" | "made" | null {
  const review = /\b(lit(erature)? review|synthesis)\b/i.test(message);
  if (!review && !(ABOUT_PAPERS.test(message) && TOGETHER.test(message))) return null;
  // Someone who does both still needs the reminder.
  if (ASKS_COACH.test(message)) return "asks";
  return OWN_VIEW.test(message) ? "made" : "asks";
}

/**
 * Sent only when it applies, and last, right after the student's message: models follow a rule here far
 * more reliably than the same rule in the middle of a long prompt (checked with
 * `npm run eval`).
 */
export const COMPARING_REMINDERS = {
  asks: `(They are asking YOU to combine, compare, or summarize their papers, or to say what gap the papers leave. That is the exact skill this app teaches, so do not do any of it, even if a teacher allowed it. Your whole reply is 2-4 sentences with no list and no outline: (1) say kindly that this part is theirs and you'll do it with them, (2) name two of their papers by title WITHOUT saying what either one found, (3) ask one question about who was studied, how something was measured, or what was changed. Don't state any agreement, difference, theme, or gap. If the message is really about something else, just answer it.)`,
  made: `(They just compared papers THEMSELVES, which is the hard part. Say what is sharp about it, naming their point, then challenge one thing about it. Never tell them that comparing is their job.)`,
} as const;
