import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { jsonCompletion } from "@/lib/ai/json";
import { MAX_IDEAS } from "@/lib/lesson";
import { STUDENT, ctx, post, readyProject, repo, useTempStore } from "./setup";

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

const { POST: write } = await import("../projects/[id]/lesson/route");
const { POST: add, DELETE: remove } = await import("../projects/[id]/lesson/ideas/route");

let done: () => void;
beforeEach(() => {
  done = useTempStore();
  vi.mocked(jsonCompletion).mockReset();
});
afterEach(() => done());

const idea = (title: string) => ({
  title, summary: "s", example: "e", misconception: "", predict: "p", task: "t", search: title,
  check: { question: "q", correct: "c", wrong: ["x", "y", "z"], why: "w" },
});
const lessonOf = (n: number) => ({
  subject: "sleep",
  concepts: Array.from({ length: n }, (_, i) => idea(`Idea ${i + 1}`)),
});
const ideasOf = async (id: string) => (await repo.getProject(STUDENT.id, id))!.state.keyConcepts;

it("keeps however many ideas the topic needs", async () => {
  const { id } = await readyProject();
  for (const [length, written, kept] of [["auto", 3, 3], ["auto", 6, 6], ["short", 2, 2], ["short", 5, 3]] as const) {
    vi.mocked(jsonCompletion).mockResolvedValueOnce(lessonOf(written));
    expect((await write(post({ length }), ctx(id))).status).toBe(200);
    expect(await ideasOf(id)).toHaveLength(kept);
  }
});

it("adds an idea they asked for without touching their answers, up to the limit", async () => {
  const { id } = await readyProject();
  vi.mocked(jsonCompletion).mockResolvedValueOnce(lessonOf(6));
  await write(post({}), ctx(id));
  await repo.mutateProjectState(STUDENT.id, id, (state) => ({
    ...state,
    keyConcepts: state.keyConcepts.map((row, i) => (i ? row : { ...row, response: "mine", understood: true })),
  }));
  vi.mocked(jsonCompletion).mockResolvedValue({ subject: "sleep", concept: idea("Dreams") });
  expect((await add(post({ wants: "dreams" }), ctx(id))).status).toBe(200);
  expect(vi.mocked(jsonCompletion).mock.lastCall![0].user).toContain("learn about next: dreams");
  const after = await ideasOf(id);
  expect(after[0]).toMatchObject({ response: "mine", understood: true });
  expect(after.at(-1)?.title).toBe("Dreams");
  await add(post({}), ctx(id));
  const calls = vi.mocked(jsonCompletion).mock.calls.length;
  expect((await add(post({}), ctx(id))).status).toBe(400);
  expect(jsonCompletion).toHaveBeenCalledTimes(calls);
  expect(await ideasOf(id)).toHaveLength(MAX_IDEAS);
});

it("removes one idea, but never leaves too few for a quiz", async () => {
  const { id } = await readyProject();
  vi.mocked(jsonCompletion).mockResolvedValueOnce(lessonOf(3));
  await write(post({}), ctx(id));
  const [first, second] = await ideasOf(id);
  expect((await remove(post({ conceptId: first.id }), ctx(id))).status).toBe(200);
  expect((await ideasOf(id)).map((row) => row.title)).toEqual(["Idea 2", "Idea 3"]);
  expect((await remove(post({ conceptId: second.id }), ctx(id))).status).toBe(400);
  expect(await ideasOf(id)).toHaveLength(2);
});
