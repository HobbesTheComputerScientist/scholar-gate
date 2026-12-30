import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { jsonCompletion } from "@/lib/ai/json";
import { openingQuestion } from "@/lib/discussions";
import { ABSTRACTS, STUDENT, ctx, post, readyProject, repo, talk, useTempStore } from "./setup";

vi.mock("@/lib/auth/session", async (original) => ({
  ...(await original<object>()),
  requireUser: async () => STUDENT,
}));
vi.mock("@/lib/db/server", () => ({ getRepo: async () => repo }));
vi.mock("@/lib/ai/json", async (original) => ({
  ...(await original<object>()),
  jsonCompletion: vi.fn(async () => ({
    effort: "solid", feedback: "Good.", followUp: "What else?", nextQuestion: "Who was studied?",
  })),
}));

const { POST: discuss } = await import("../projects/[id]/discuss/route");
const { POST: lesson } = await import("../projects/[id]/lesson/respond/route");
const { POST: choose } = await import("../projects/[id]/question/route");

let done: () => void;
beforeEach(() => {
  done = useTempStore();
  vi.mocked(jsonCompletion).mockClear();
});
afterEach(() => done());

const claim = (answer: string) => ({
  kind: "paper", targetId: "W4", question: openingQuestion("paper").question, answer,
});

describe("work that isn't the student's own", () => {
  it("turns back a pasted summary without using an AI request, and keeps nothing", async () => {
    const { id } = await readyProject({}, 4);
    const response = await discuss(post(claim(ABSTRACTS[4])), ctx(id));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/paper's summary/);
    expect(jsonCompletion).not.toHaveBeenCalled();
    expect((await repo.getProject(STUDENT.id, id))?.state.discussions).toHaveLength(4);
  });

  it("turns back a lesson answer pasted from the lesson, but not one in the student's words", async () => {
    const summary = "Memory consolidation is how the brain turns new, shaky memories into stable ones, mostly while you sleep at night.";
    const { id } = await readyProject({
      keyConcepts: [{
        id: "c1", title: "Consolidation", summary, example: "", misconception: "", predict: "", check: null,
        task: "Explain it.", resources: [], guess: "", response: "", feedback: "", understood: false,
      }],
    });
    const answer = (text: string) => lesson(post({ conceptId: "c1", answer: text }), ctx(id));
    expect((await answer(summary)).status).toBe(400);
    expect(jsonCompletion).not.toHaveBeenCalled();
    expect((await repo.getProject(STUDENT.id, id))?.state.keyConcepts[0].understood).toBe(false);
    expect((await answer("Sleeping makes the stuff you just learned stick, so it is harder to lose.")).status).toBe(200);
  });

  it("accepts the same idea in the student's words", async () => {
    const { id } = await readyProject({}, 4);
    const response = await discuss(
      post(claim("When school began later, kids got about half an hour more sleep and did better in class.")),
      ctx(id),
    );
    expect(response.status).toBe(200);
    expect(jsonCompletion).toHaveBeenCalledOnce();
  });

  it("asks for something new when a critique is reused on another paper", async () => {
    const { id } = await readyProject(
      { discussions: [talk("paper", "W0", "The sample was small."), { ...talk("paper", "W4"), turns: [], next: { lens: "trust", question: "How sure are you?" } }] },
      1,
    );
    const answer = (text: string) =>
      discuss(post({ kind: "paper", targetId: "W4", question: "How sure are you?", answer: text }), ctx(id));
    const repeated = await answer("the sample was SMALL");
    expect(repeated.status).toBe(400);
    expect((await repeated.json()).error).toMatch(/another paper/);
    expect((await answer("Grades can rise for other reasons, like easier tests.")).status).toBe(200);
  });

  it("won't put the coach's sentence in the plan, but allows the student's own quoted back", async () => {
    const { id } = await readyProject({ synthesis: talk("synthesis", "papers") });
    const say = (role: "user" | "assistant", content: string) =>
      repo.insertMessage({ userId: STUDENT.id, projectId: id, role, content });
    const coachs = "None of these studies looked at short naps taken at home by students after a normal school day.";
    const mine = "I want to know if a short nap after school helps my friends learn words";
    await say("user", mine);
    await say("assistant", `${coachs} You said: "${mine}". How would you test it?`);
    const plan = { question: mine, gap: "Nobody checked naps at home, only in labs with adults watching.", why: "It matters to me and my friends." };
    const copied = await choose(post({ ...plan, gap: coachs }), ctx(id));
    expect(copied.status).toBe(400);
    expect((await repo.getProject(STUDENT.id, id))?.state.noveltyClaim).not.toBe(coachs);
    expect((await choose(post(plan), ctx(id))).status).toBe(200);
  });

  it("keeps the question locked until the papers are compared", async () => {
    const { id } = await readyProject();
    const plan = { question: "Do short naps after school help teens learn words?", gap: "Nobody checked naps at home.", why: "It matters to me." };
    expect((await choose(post(plan), ctx(id))).status).toBe(400);
  });
});
