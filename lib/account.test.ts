import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deleteAllProjects, exportData } from "@/lib/account";
import { createDocRepo } from "@/lib/db/doc-repo";
import { localBackend, reloadLocalStore } from "@/lib/db/local-store";
import { emptyProjectState } from "@/lib/db/types";

const me = { id: "me", email: "me@test.invalid", displayName: "Me" };
const repo = createDocRepo(localBackend);
let dir: string;

async function addProject(userId: string, interest: string) {
  const project = await repo.createProject({
    userId, name: interest, state: { ...emptyProjectState(), interest },
  });
  const owner = { userId, projectId: project.id };
  for (let i = 0; i < 130; i += 1) {
    await repo.insertMessage({ ...owner, role: "user", content: `${interest} message ${i}` });
  }
  const quiz = {
    ...owner, topic: interest, score: 0, passed: false, studentAnswers: [],
    questions: [{ id: "q", prompt: "Why?", rubric: "SECRET RUBRIC", correctOption: "SECRET OPTION" }],
  };
  await repo.insertOrientCheck({ ...quiz, score: 80, passed: true, studentAnswers: [{ questionId: "q", answer: "Because" }] });
  await repo.insertOrientCheck({ ...quiz, questions: [{ ...quiz.questions[0], prompt: "UNFINISHED QUIZ" }] });
}

describe("a person's own data", () => {
  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "coach-account-"));
    vi.stubEnv("RESEARCH_COACH_DATA_DIR", dir);
    reloadLocalStore();
    await addProject("me", "my topic");
    await addProject("someone-else", "their topic");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    reloadLocalStore();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("exports all of their work, nobody else's, and no quiz answers", async () => {
    const data = await exportData(repo, me);
    const text = JSON.stringify(data);
    expect(data.projects).toHaveLength(1);
    expect(data.projects[0].chat).toHaveLength(130);
    expect(data.projects[0].quizzes).toMatchObject([
      { score: 80, answers: [{ question: "Why?", answer: "Because" }] },
    ]);
    expect(text).not.toMatch(/SECRET|UNFINISHED|their topic/);
  });

  it("deletes all of their projects and nobody else's", async () => {
    expect(await deleteAllProjects(repo, "me")).toBe(1);
    expect(await repo.listProjects("me")).toEqual([]);
    expect(await repo.listProjects("someone-else")).toHaveLength(1);
  });
});
