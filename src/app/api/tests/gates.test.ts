import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { STUDENT, ctx, post, readyProject, repo, useTempStore } from "./setup";

vi.mock("@/lib/auth/session", async (original) => ({
  ...(await original<object>()),
  requireUser: async () => STUDENT,
}));
vi.mock("@/lib/db/server", () => ({ getRepo: async () => repo }));

const { PATCH: save } = await import("../projects/[id]/route");
const { POST: resolve } = await import("../patches/[id]/route");

let done: () => void;
beforeEach(() => {
  done = useTempStore();
});
afterEach(() => done());

const QUESTION = "Do short naps help teens remember new words?";
const GAP = "Nobody tested naps taken at home.";
const stateOf = async (id: string) => (await repo.getProject(STUDENT.id, id))!.state;

it("can't choose a question by saving it directly", async () => {
  const { id } = await readyProject({}, 0);
  for (const edit of [{ chosenQuestion: QUESTION }, { noveltyClaim: GAP }]) {
    expect((await save(post(edit), ctx(id))).status).toBe(400);
  }
  expect(await stateOf(id)).toMatchObject({ chosenQuestion: null, noveltyClaim: null });
});

it("keeps a question the coach offered to save as an idea, not as the choice", async () => {
  const { id } = await readyProject({}, 0);
  const patch = await repo.insertPatch({
    userId: STUDENT.id,
    projectId: id,
    tool: "update_state",
    payload: { chosenQuestion: QUESTION, noveltyClaim: GAP },
  });
  expect((await resolve(post({ action: "accepted" }), ctx(patch.id))).status).toBe(200);
  const state = await stateOf(id);
  expect(state).toMatchObject({ chosenQuestion: null, noveltyClaim: null, identifiedGaps: [GAP] });
  expect(state.candidateQuestions.map((idea) => idea.text)).toContain(QUESTION);
});
