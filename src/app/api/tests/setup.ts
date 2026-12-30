import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { vi } from "vitest";

import { createDocRepo } from "@/lib/db/doc-repo";
import { localBackend, reloadLocalStore } from "@/lib/db/local-store";
import { emptyProjectState, type Discussion, type ProjectState } from "@/lib/db/types";
import { LENSES } from "@/lib/discussions";

export const repo = createDocRepo(localBackend);
export const STUDENT = { id: "student", email: null, displayName: "Student", guest: true };

/** A new, empty store for each test. Returns the clean-up. */
export function useTempStore(): () => void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "coach-routes-"));
  vi.stubEnv("RESEARCH_COACH_DATA_DIR", dir);
  reloadLocalStore();
  return () => {
    vi.unstubAllEnvs();
    reloadLocalStore();
    fs.rmSync(dir, { recursive: true, force: true });
  };
}

export const ABSTRACTS = [
  "We tested 60 high school students. Those who napped for 60 minutes recalled more word pairs than those who stayed awake.",
  "56 adolescents had either 9 or 5 hours in bed for 5 nights. Vocabulary recall did not differ between the groups.",
  "A survey of 1,200 teenagers found that those reporting more evening phone use also reported less sleep.",
  "24 college students practised a finger-tapping task. Speed improved more after a night of sleep than after a day awake.",
  "One school district moved start times 50 minutes later. Students slept 34 minutes more and median grades rose 4.5%.",
];

export const talk = (
  kind: Discussion["kind"],
  targetId: string,
  answer = "They only studied a small group, so I am not sure it fits everyone.",
): Discussion => ({
  kind,
  targetId,
  turns: LENSES[kind].map((lens) => ({ lens: lens.id, question: "?", answer, feedback: "ok", effort: "solid" })),
  next: null,
});

/** A project with Part 1 done and five discussed papers. */
export async function readyProject(edit: Partial<ProjectState> = {}, discussed = 5) {
  const project = await repo.createProject({
    userId: STUDENT.id,
    name: "Naps",
    state: {
      ...emptyProjectState(),
      phase: "find_question",
      interest: "How naps affect memory in teens",
      candidateQuestions: [{ id: "q1", text: "Do naps help students remember words?", notes: "" }],
      discussions: ABSTRACTS.slice(0, discussed).map((_, i) => talk("paper", `W${i}`)),
      ...edit,
    },
  });
  for (const [i, abstract] of ABSTRACTS.entries()) {
    await repo.insertPaper({
      userId: STUDENT.id, projectId: project.id, source: "openalex", externalId: `W${i}`,
      title: `Paper ${i}`, authors: ["A"], year: 2020, abstract, url: null, citationCount: 1,
      stance: "neutral", doi: null, publicationYear: 2020, openAccessUrl: null,
    });
  }
  return project;
}

export const post = (body: unknown) =>
  new Request("http://localhost/api", { method: "POST", body: JSON.stringify(body) });
export const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
