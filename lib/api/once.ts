/**
 * A dropped connection or a double tap can ask for the same lesson or quiz
 * twice. While the first is still being written, everyone who asks gets that
 * one, so it uses the AI allowance once. Per server, like the other limits.
 */
const globalForOnce = globalThis as typeof globalThis & {
  __researchCoachOnce?: Map<string, Promise<unknown>>;
};

export function once<T>(key: string, run: () => Promise<T>): Promise<T> {
  const running = (globalForOnce.__researchCoachOnce ??= new Map());
  const current = running.get(key) as Promise<T> | undefined;
  if (current) return current;
  const next = run().finally(() => running.delete(key));
  running.set(key, next);
  return next;
}
