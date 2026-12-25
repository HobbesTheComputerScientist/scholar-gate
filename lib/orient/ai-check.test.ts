import { beforeEach, describe, expect, it, vi } from "vitest";

import { emptyProjectState, type OrientCheck, type OrientCheckQuestion } from "@/lib/db/types";

const jsonCompletion = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/json", () => ({
  jsonCompletion,
  orBusy: (_label: string, run: () => Promise<unknown>) => run(),
}));

import { generateQuiz, gradeQuiz, isRepeat } from "@/lib/orient/ai-check";
import { QUIZ_LENGTH, isBlankAnswer } from "@/lib/orient/check";

const state = {
  ...emptyProjectState(),
  interest: "sleep and memory in teens",
  candidateQuestions: [
    { id: "a", text: "Do naps help recall?", notes: "" },
    { id: "b", text: "Does screen time cut sleep?", notes: "" },
  ],
};

const questions: OrientCheckQuestion[] = [
  ...Array.from({ length: 12 }, (_, n) => ({
    id: `choice-${n + 1}`,
    prompt: `Pick ${n}?`,
    rubric: "right",
    type: "choice" as const,
    options: ["right", "wrong", "other", "nope"],
    correctOption: "right",
    explanation: "Because.",
  })),
  { id: "written-1", prompt: "Explain it?", rubric: "r", type: "short" },
  { id: "written-2", prompt: "Reason?", rubric: "r", type: "short" },
  { id: "project", prompt: "Measure what?", rubric: "r", type: "short" },
];
/** `right` correct picks, then the three written answers. */
const answers = (right: number, written: string[]) =>
  questions.map((q, i) => ({
    questionId: q.id,
    answer: i < 12 ? (i < right ? "right" : "wrong") : (written[i - 12] ?? ""),
  }));

const gradeAll = (score: number) =>
  jsonCompletion.mockImplementation(async ({ user }: { user: string }) => ({
    results: (JSON.parse(user).items as { questionId: string }[]).map((item) => ({
      questionId: item.questionId,
      score,
      feedback: "Good.",
    })),
  }));

beforeEach(() => {
  jsonCompletion.mockReset();
});

describe("quiz grading", () => {
  it("passes solid work with a few misses, however short the answers", async () => {
    gradeAll(90);
    const grade = await gradeQuiz(questions, answers(9, ["Replay.", "It fades.", "Scores."]), state);
    expect(grade.score).toBe(81);
    expect(grade.passed).toBe(true);
  });

  it("explains a miss, since the quiz is never reused", async () => {
    gradeAll(90);
    const grade = await gradeQuiz(questions, answers(11, ["a", "b", "c"]), state);
    expect(grade.perQuestion[11]).toMatchObject({
      passed: false,
      correctOption: "right",
      reason: "Because.",
    });
  });

  it("does not let perfect picks carry nonsense or blank writing", async () => {
    gradeAll(30);
    expect((await gradeQuiz(questions, answers(12, ["asdf", "idk", "x"]), state)).score).toBe(60);
    const blank = await gradeQuiz(questions, answers(12, [" ... "]), state);
    expect(blank.passed).toBe(false);
  });

  it("records nothing when the AI is down or skips an answer", async () => {
    jsonCompletion.mockRejectedValue(new Error("busy"));
    await expect(gradeQuiz(questions, answers(12, ["a", "b", "c"]), state)).rejects.toThrow();
    jsonCompletion.mockResolvedValue({
      results: [{ questionId: "written-1", score: 90, feedback: "Good." }],
    });
    await expect(gradeQuiz(questions, answers(12, ["a", "b", "c"]), state)).rejects.toThrow();
  });

  it("spots blank answers in any alphabet", () => {
    expect(isBlankAnswer(" ?! ")).toBe(true);
    expect(isBlankAnswer("睡眠")).toBe(false);
  });
});

const made = (count: number, word = "first") => ({
  choice: Array.from({ length: count }, (_, n) => ({
    idea: 1,
    prompt: `${word}alpha${n} ${word}beta${n} ${word}gamma${n}?`,
    correct: "a",
    wrong: ["b", "c", "d"],
    why: "e",
  })),
  written: [
    { idea: 1, prompt: `Explain ${word}delta ${word}epsilon`, rubric: "Says it." },
    { idea: 2, prompt: `Judge ${word}zeta ${word}eta`, rubric: "Says why." },
  ],
});

describe("quiz questions", () => {
  it("builds 15 questions, dropping an unusable one", async () => {
    const raw = made(13);
    raw.choice[0].wrong = ["a", "b", "c"];
    jsonCompletion.mockResolvedValue(raw);
    const quiz = await generateQuiz(state, []);
    expect(quiz).toHaveLength(QUIZ_LENGTH);
    expect(QUIZ_LENGTH).toBeGreaterThanOrEqual(15);
    expect(quiz.filter((q) => q.type === "choice")).toHaveLength(12);
    expect(new Set(quiz.map((q) => q.id)).size).toBe(QUIZ_LENGTH);
  });

  it("asks for different questions on the next attempt", async () => {
    jsonCompletion.mockResolvedValueOnce(made(13));
    const first = await generateQuiz(state, []);
    // A model that only repeats itself is asked again.
    jsonCompletion.mockResolvedValueOnce(made(13)).mockResolvedValueOnce(made(13, "second"));
    const second = await generateQuiz(state, [{ questions: first } as OrientCheck]);
    expect(jsonCompletion.mock.calls[1][0].user).toContain(first[0].prompt);
    expect(second.some((q) => first.some((old) => old.prompt === q.prompt))).toBe(false);
    expect(second.at(-1)?.prompt).not.toBe(first.at(-1)?.prompt);
  });

  it("spots a reworded question", () => {
    const old = "Explain in your own words how turbulence can change the vertical distribution of microplastics in a river.";
    expect(
      isRepeat("Explain how river turbulence after rain can change the vertical distribution of microplastics.", [old]),
    ).toBe(true);
    expect(isRepeat("Why would a finer net give a higher count of microplastics?", [old])).toBe(false);
  });

  it("tries again when too few questions are usable, then gives up", async () => {
    jsonCompletion.mockResolvedValueOnce(made(5)).mockResolvedValueOnce(made(12));
    expect(await generateQuiz(state, [])).toHaveLength(QUIZ_LENGTH);
    jsonCompletion.mockResolvedValue(made(5));
    await expect(generateQuiz(state, [])).rejects.toThrow();
  });
});
