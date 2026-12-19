import { beforeEach, describe, expect, it, vi } from "vitest";

import { emptyProjectState } from "@/lib/db/types";

const groqJson = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/groq", async (original) => ({
  ...(await original<typeof import("@/lib/ai/groq")>()),
  getGroqApiKey: () => "test",
  groqJson,
}));

import { gradeOrientCheckWithAI } from "@/lib/orient/ai-check";

const state = { ...emptyProjectState(), interest: "sleep and memory" };
const ids = ["subject-1", "subject-2", "subject-3", "candidate"];
const questions = ids.map((id) => ({ id, prompt: `Explain ${id}?`, rubric: "r" }));

describe("gradeOrientCheckWithAI", () => {
  beforeEach(() => {
    groqJson.mockReset();
    groqJson.mockImplementation(async ({ user }: { user: string }) => ({
      results: (JSON.parse(user).items as { questionId: string }[]).map((item) => ({
        questionId: item.questionId,
        score: 90,
        feedback: "Right.",
      })),
    }));
  });

  it("grades all four answers even when they are short", async () => {
    const grade = await gradeOrientCheckWithAI(
      questions,
      ids.map((questionId) => ({ questionId, answer: "Replay stabilises memories." })),
      state,
    );
    expect(grade.gradedBy).toBe("ai");
    expect(grade.perQuestion.map((row) => row.score)).toEqual([90, 90, 90, 90]);
    expect(grade.passed).toBe(true);
  });

  it("scores only blank answers as unanswered", async () => {
    const grade = await gradeOrientCheckWithAI(
      questions,
      [
        { questionId: "subject-1", answer: "Réponse courte." },
        { questionId: "subject-2", answer: " ... " },
      ],
      state,
    );
    expect(grade.perQuestion.map((row) => row.score)).toEqual([90, 0, 0, 0]);
    expect(grade.passed).toBe(false);
  });
});
