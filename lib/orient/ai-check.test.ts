import { beforeEach, describe, expect, it, vi } from "vitest";

import { emptyProjectState, type OrientCheckQuestion } from "@/lib/db/types";

const jsonCompletion = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/json", () => ({ jsonCompletion }));

import {
  generateOrientCheckQuestions,
  gradeOrientCheckWithAI,
} from "@/lib/orient/ai-check";

const state = { ...emptyProjectState(), interest: "sleep and memory in teens" };
const questions: OrientCheckQuestion[] = [
  ...[1, 2, 3].map((n) => ({
    id: `choice-${n}`,
    prompt: `Pick ${n}?`,
    rubric: "right",
    type: "choice" as const,
    options: ["right", "wrong", "other", "nope"],
    correctOption: "right",
    explanation: "Because.",
    hint: "Think.",
  })),
  { id: "written", prompt: "Explain it?", rubric: "r", type: "short" },
  { id: "candidate", prompt: "Measure what?", rubric: "r", type: "short" },
];
const answers = (values: string[]) =>
  questions.map((q, i) => ({ questionId: q.id, answer: values[i] ?? "" }));

const gradeAll = (score: number) =>
  jsonCompletion.mockImplementation(async ({ user }: { user: string }) => ({
    results: (JSON.parse(user).items as { questionId: string }[]).map((item) => ({
      questionId: item.questionId,
      score,
      feedback: "Good.",
    })),
  }));

describe("quiz grading", () => {
  beforeEach(() => {
    jsonCompletion.mockReset();
  });

  it("grades every question, however short the answer", async () => {
    gradeAll(90);
    const grade = await gradeOrientCheckWithAI(
      questions,
      answers(["right", "right", "right", "Replay.", "Compare scores."]),
      state,
    );
    expect(grade.perQuestion.map((row) => row.score)).toEqual([100, 100, 100, 90, 90]);
    expect(grade.passed).toBe(true);
  });

  it("allows one wrong pick, and does not reveal the right one", async () => {
    gradeAll(85);
    const grade = await gradeOrientCheckWithAI(
      questions,
      answers(["wrong", "right", "right", "a", "b"]),
      state,
    );
    expect(grade.perQuestion[0].score).toBe(0);
    expect(grade.perQuestion[0].reason).not.toContain("right");
    expect(grade.passed).toBe(true);
  });

  it("gives no points for nonsense, so lucky picks alone cannot pass", async () => {
    gradeAll(30);
    const grade = await gradeOrientCheckWithAI(
      questions,
      answers(["right", "right", "right", "asdf", "idk"]),
      state,
    );
    expect(grade.score).toBe(60);
    expect(grade.passed).toBe(false);
  });

  it("fails blank answers", async () => {
    gradeAll(100);
    const grade = await gradeOrientCheckWithAI(questions, answers(["right", " ... "]), state);
    expect(grade.perQuestion.map((row) => row.score)).toEqual([100, 0, 0, 0, 0]);
    expect(grade.passed).toBe(false);
  });

  it("still grades when the AI is down", async () => {
    jsonCompletion.mockRejectedValue(new Error("busy"));
    const long =
      "Because brains replay new facts during deep sleep, which makes them stick for much longer.";
    const grade = await gradeOrientCheckWithAI(
      questions,
      answers(["right", "right", "right", long, long]),
      state,
    );
    expect(grade.gradedBy).toBe("heuristic");
    expect(grade.passed).toBe(true);
  });
});

describe("quiz questions", () => {
  beforeEach(() => {
    jsonCompletion.mockReset();
  });

  it("builds three choices, one written, and one project question", async () => {
    jsonCompletion.mockResolvedValue({
      choice: [1, 2, 3].map((n) => ({
        prompt: `What happens in case ${n}?`,
        correct: "a",
        wrong: ["b", "c", "d"],
        explanation: "e",
        hint: "h",
      })),
      written: { prompt: "Explain the key idea.", rubric: "Says the key idea.", hint: "h" },
    });
    const { questions: built, source } = await generateOrientCheckQuestions(state, []);
    expect(source).toBe("ai");
    expect(built.map((q) => q.type)).toEqual(["choice", "choice", "choice", "short", "short"]);
    expect([...built[0].options!].sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("falls back to built-in questions on unusable output", async () => {
    jsonCompletion.mockResolvedValue({ choice: [] });
    const { questions: built, source } = await generateOrientCheckQuestions(state, []);
    expect(source).toBe("template");
    expect(built).toHaveLength(4);
  });
});
