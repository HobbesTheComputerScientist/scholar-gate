/**
 * Keeps one person from using up the shared AI allowance. Counts live in
 * memory, so on serverless hosts each instance counts separately: a brake on
 * accidents and spam, not a hard quota.
 */

const PER_MINUTE = 15;
const DAY_MS = 24 * 60 * 60_000;

const globalForLimit = globalThis as typeof globalThis & {
  __researchCoachAiCalls?: Map<string, number[]>;
};

export class RateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RateLimitError";
  }
}

function perDay(): number {
  const value = Number(process.env.AI_DAILY_LIMIT_PER_USER);
  return Number.isFinite(value) && value > 0 ? value : 150;
}

export function guardAi(userId: string, now = Date.now()): void {
  const calls = (globalForLimit.__researchCoachAiCalls ??= new Map());
  const recent = (calls.get(userId) ?? []).filter((at: number) => now - at < DAY_MS);
  if (recent.filter((at: number) => now - at < 60_000).length >= PER_MINUTE) {
    throw new RateLimitError("You're going fast! Take a one-minute break, then try again.");
  }
  if (recent.length >= perDay()) {
    throw new RateLimitError(
      "You've used today's AI help. Your work is saved, so come back tomorrow.",
    );
  }
  calls.set(userId, [...recent, now]);
}
