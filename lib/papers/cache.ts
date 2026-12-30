/**
 * Remembers paper lookups for a while, shared by everyone on this server. A
 * class searching one topic costs one request, and a hiccup at OpenAlex can be
 * covered by a slightly old answer. AI explanations of a paper are kept the same
 * way. Holds search words and fingerprints only, never who asked.
 */

const FRESH_MS = 60 * 60_000;
/** How old an answer may be when a new one can't be fetched. */
const STALE_MS = 24 * 60 * 60_000;
const MAX_ENTRIES = 300;

type Entry = { at: number; value: unknown };

const globalForCache = globalThis as typeof globalThis & {
  __researchCoachPapers?: { saved: Map<string, Entry>; running: Map<string, Promise<unknown>> };
};

function store() {
  return (globalForCache.__researchCoachPapers ??= { saved: new Map(), running: new Map() });
}

export function clearPaperCache() {
  globalForCache.__researchCoachPapers = undefined;
}

export async function remember<T>(key: string, load: () => Promise<T>): Promise<T> {
  const { saved, running } = store();
  const entry = saved.get(key);
  const age = entry ? Date.now() - entry.at : Infinity;
  if (entry && age < FRESH_MS) return structuredClone(entry.value) as T;

  // Two people asking at once share one request.
  let request = running.get(key) as Promise<T> | undefined;
  if (!request) {
    request = load().finally(() => running.delete(key));
    running.set(key, request);
  }
  try {
    const value = await request;
    // Re-adding moves it to the end, so the oldest entries are dropped first.
    saved.delete(key);
    saved.set(key, { at: Date.now(), value });
    if (saved.size > MAX_ENTRIES) saved.delete(saved.keys().next().value!);
    return structuredClone(value);
  } catch (error) {
    if (entry && age < STALE_MS) return structuredClone(entry.value) as T;
    throw error;
  }
}
