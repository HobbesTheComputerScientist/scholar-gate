import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { jsonCompletion } from "@/lib/ai/json";
import { clearPaperCache } from "@/lib/papers/cache";
import { ABSTRACTS, STUDENT, ctx, post, readyProject, repo, useTempStore } from "./setup";

vi.mock("@/lib/auth/session", async (original) => ({
  ...(await original<object>()),
  requireUser: async () => STUDENT,
}));
vi.mock("@/lib/db/server", () => ({ getRepo: async () => repo }));
vi.mock("@/lib/learning-links", () => ({ linksForLesson: async () => [] }));
vi.mock("@/lib/ai/json", async (original) => ({
  ...(await original<object>()),
  jsonCompletion: vi.fn(),
}));

const { POST: explain } = await import("../papers/explain/route");
const { POST: lesson } = await import("../projects/[id]/lesson/route");

let done: () => void;
beforeEach(() => {
  done = useTempStore();
  clearPaperCache();
  vi.mocked(jsonCompletion).mockReset();
});
afterEach(() => done());

const soon = <T,>(value: T) => () => new Promise<T>((resolve) => setTimeout(() => resolve(value), 5));

describe("not paying twice", () => {
  it("explains a paper once, however many students ask", async () => {
    vi.mocked(jsonCompletion).mockImplementation(
      soon({ inShort: "a", whatTheyDid: "b", whatTheyFound: "c", words: [], lookFor: "Who took part?" }),
    );
    const ask = (abstract: string) => explain(post({ title: "Naps", abstract }));
    const replies = await Promise.all([ask(ABSTRACTS[0]), ask(ABSTRACTS[0])]);
    replies.push(await ask(ABSTRACTS[0]));
    expect(replies.map((reply) => reply.status)).toEqual([200, 200, 200]);
    expect(jsonCompletion).toHaveBeenCalledTimes(1);
    await ask(ABSTRACTS[1]);
    expect(jsonCompletion).toHaveBeenCalledTimes(2);
  });

  it("writes one lesson when a phone asks again before the first is done", async () => {
    const concept = {
      title: "Sleep", summary: "s", example: "e", misconception: "", predict: "p", task: "t", search: "Sleep",
      check: { question: "q", correct: "c", wrong: ["x", "y", "z"], why: "w" },
    };
    vi.mocked(jsonCompletion).mockImplementation(
      soon({ subject: "sleep", concepts: [1, 2, 3, 4, 5].map((n) => ({ ...concept, title: `Idea ${n}` })) }),
    );
    const { id } = await readyProject();
    const replies = await Promise.all([lesson(post({}), ctx(id)), lesson(post({}), ctx(id))]);
    expect(replies.map((reply) => reply.status)).toEqual([200, 200]);
    expect(jsonCompletion).toHaveBeenCalledTimes(1);
    expect((await repo.getProject(STUDENT.id, id))?.state.keyConcepts).toHaveLength(5);
  });
});
