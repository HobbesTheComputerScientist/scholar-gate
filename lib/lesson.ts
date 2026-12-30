/** How long a lesson can be. Free of server code, so the browser can use it. */
export const LESSON_LENGTHS = ["short", "auto", "deep"] as const;
export type LessonLength = (typeof LESSON_LENGTHS)[number];

/** Few enough to finish, enough to ask a good question. */
export const MIN_IDEAS = 2;
/** The quiz has 12 choice questions, so every idea still gets asked about. */
export const MAX_IDEAS = 8;

/**
 * Ideas in a new lesson. Never more than 6 at once: the free AI plan counts
 * reserved output, and 7 would not fit in one minute's allowance.
 */
export const LENGTHS: Record<LessonLength, { name: string; about: string; from: number; to: number }> = {
  short: { name: "Quick", about: "2 or 3 ideas, just the essentials", from: 2, to: 3 },
  auto: { name: "Fit my topic", about: "Your coach decides, from 3 to 6 ideas", from: 3, to: 6 },
  deep: { name: "Deep dive", about: "6 ideas, more detail", from: 6, to: 6 },
};
