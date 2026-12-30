import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { jsonCompletion } from "@/lib/ai/json";
import { runCoach } from "@/lib/ai/run-coach";
import { STUDENT, ctx, post, readyProject, repo, useTempStore } from "./setup";

vi.mock("@/lib/auth/session", async (original) => ({
  ...(await original<object>()),
  requireUser: async () => STUDENT,
}));
vi.mock("@/lib/db/server", () => ({ getRepo: async () => repo }));
vi.mock("@/lib/ai/run-coach", () => ({ runCoach: vi.fn(), runRollingSummary: async () => null }));
vi.mock("@/lib/ai/json", async (original) => ({
  ...(await original<object>()),
  jsonCompletion: vi.fn(),
}));

const { POST: chat } = await import("../chat/route");
const { GET: quizzes, POST: quiz } = await import("../projects/[id]/orient-check/route");

let done: () => void;
beforeEach(() => {
  done = useTempStore();
});
afterEach(() => done());

describe("chat", () => {
  const send = async (projectId: string, message: string) =>
    (await chat(post({ projectId, message }))).text();
  const saved = async (projectId: string) =>
    (await repo.listRecentMessages(STUDENT.id, projectId, 20)).map((row) => `${row.role}: ${row.content}`);

  it("keeps one copy of a message that is sent again after a failure", async () => {
    const { id } = await readyProject();
    vi.mocked(runCoach).mockImplementationOnce(async function* () {
      throw new Error("down");
    });
    expect(await send(id, "What is a sample?")).toContain('"type":"error"');
    vi.mocked(runCoach).mockImplementation(async function* () {
      yield { type: "text", delta: "A small part of a group." };
    });
    expect(await send(id, "What is a sample?")).toContain('"type":"done"');
    expect(await saved(id)).toEqual(["user: What is a sample?", "assistant: A small part of a group."]);
    // Asking the same thing later is a new message.
    await send(id, "What is a sample?");
    expect(await saved(id)).toHaveLength(4);
  });
});

describe("quiz", () => {
  const question = {
    id: "q1", prompt: "What is a sample?", kind: "define" as const, type: "choice" as const,
    options: ["Part of a group", "A song"], correctOption: "Part of a group",
    explanation: "SECRET WHY", rubric: "SECRET RUBRIC",
  };

  it("never sends the answers, and counts each quiz once", async () => {
    const { id } = await readyProject();
    const check = await repo.insertOrientCheck({
      userId: STUDENT.id, projectId: id, topic: "naps", questions: [question as never],
      studentAnswers: [], score: 0, passed: false,
    });
    const listed = await (await quizzes(new Request("http://localhost"), ctx(id))).text();
    expect(listed).toContain("What is a sample?");
    expect(listed).not.toMatch(/SECRET|correctOption/);

    const submit = () =>
      quiz(post({ action: "submit", checkId: check.id, answers: [{ questionId: "q1", answer: "Part of a group" }] }), ctx(id));
    const first = await submit();
    expect(first.status).toBe(200);
    expect(jsonCompletion).not.toHaveBeenCalled();
    expect((await submit()).status).toBe(409);
  });
});
