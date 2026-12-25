import { randomUUID } from "crypto";

import { nameAfterEdit } from "@/lib/db/project-name";
import type { DbRepo } from "@/lib/db/repo";
import type {
  ChatMessage,
  Decision,
  OrientCheck,
  Paper,
  Profile,
  Project,
  ProposedPatch,
  Summary,
} from "@/lib/db/types";

/** Everything that belongs to one project, stored and saved as one document. */
export type ProjectDoc = {
  project: Project;
  papers: Paper[];
  decisions: Decision[];
  messages: ChatMessage[];
  summaries: Summary[];
  patches: ProposedPatch[];
  orientChecks: OrientCheck[];
};

/** Where documents live (a local file, or a jsonb column in Supabase). */
export type DocBackend = {
  /** Newest first. */
  list(userId: string): Promise<ProjectDoc[]>;
  load(userId: string, projectId: string): Promise<ProjectDoc | null>;
  insert(doc: ProjectDoc): Promise<void>;
  /**
   * Atomically changes one document: `change` edits a private copy, which is
   * saved only if nobody else saved in between. Null when it does not exist.
   */
  mutate<T>(
    userId: string,
    projectId: string,
    change: (doc: ProjectDoc) => T,
  ): Promise<{ result: T } | null>;
  remove(userId: string, projectId: string): Promise<void>;
  getProfile(userId: string): Promise<Profile | null>;
  saveProfile(profile: Profile): Promise<void>;
};

export function emptyDoc(project: Project): ProjectDoc {
  return {
    project,
    papers: [],
    decisions: [],
    messages: [],
    summaries: [],
    patches: [],
    orientChecks: [],
  };
}

const now = () => new Date().toISOString();

/** The app's repository on top of any document backend. */
export function createDocRepo(backend: DocBackend): DbRepo {
  async function change<T>(
    userId: string,
    projectId: string,
    edit: (doc: ProjectDoc) => T,
  ): Promise<T> {
    const outcome = await backend.mutate(userId, projectId, edit);
    if (!outcome) throw new Error("Project not found.");
    return outcome.result;
  }

  async function read<T>(
    userId: string,
    projectId: string,
    pick: (doc: ProjectDoc) => T,
    empty: T,
  ): Promise<T> {
    const doc = await backend.load(userId, projectId);
    return doc ? pick(doc) : empty;
  }

  /** Papers, patches, and checks are addressed by their own id. */
  async function owner(
    userId: string,
    has: (doc: ProjectDoc) => boolean,
    missing: string,
  ): Promise<string> {
    const doc = (await backend.list(userId)).find(has);
    if (!doc) throw new Error(missing);
    return doc.project.id;
  }

  return {
    async upsertProfile(profile) {
      const existing = await backend.getProfile(profile.id);
      const next: Profile = {
        id: profile.id,
        email: profile.email,
        displayName: profile.displayName,
        createdAt: existing?.createdAt ?? profile.createdAt ?? now(),
      };
      await backend.saveProfile(next);
      return next;
    },
    getProfile: (userId) => backend.getProfile(userId),

    async listProjects(userId) {
      return (await backend.list(userId)).map((doc) => doc.project);
    },
    getProject: (userId, projectId) =>
      read<Project | null>(userId, projectId, (doc) => doc.project, null),
    async createProject({ userId, name, state }) {
      const project: Project = {
        id: randomUUID(),
        userId,
        name,
        state,
        createdAt: now(),
        updatedAt: now(),
      };
      await backend.insert(emptyDoc(project));
      return project;
    },
    mutateProjectState: (userId, projectId, edit) =>
      change(userId, projectId, (doc) => {
        const state = edit(doc.project.state);
        doc.project = {
          ...doc.project,
          name: nameAfterEdit(doc.project, state),
          state,
          updatedAt: now(),
        };
        return doc.project;
      }),
    deleteProject: (userId, projectId) => backend.remove(userId, projectId),

    listPapers: (userId, projectId) =>
      read(userId, projectId, (doc) => doc.papers, []),
    insertPaper: (paper) =>
      change(paper.userId, paper.projectId, (doc) => {
        const duplicate = doc.papers.find(
          (row) =>
            row.source === paper.source && row.externalId === paper.externalId,
        );
        if (duplicate) return duplicate;
        const created: Paper = { ...paper, id: randomUUID(), createdAt: now() };
        doc.papers.push(created);
        return created;
      }),
    async updatePaperStance(userId, paperId, stance) {
      const projectId = await owner(
        userId,
        (doc) => doc.papers.some((row) => row.id === paperId),
        "Paper not found.",
      );
      return change(userId, projectId, (doc) => {
        const paper = doc.papers.find((row) => row.id === paperId);
        if (!paper) throw new Error("Paper not found.");
        paper.stance = stance;
        return paper;
      });
    },
    async deletePaper(userId, paperId) {
      const projectId = await owner(
        userId,
        (doc) => doc.papers.some((row) => row.id === paperId),
        "Paper not found.",
      );
      await change(userId, projectId, (doc) => {
        doc.papers = doc.papers.filter((row) => row.id !== paperId);
      });
    },

    listOrientChecks: (userId, projectId) =>
      read(userId, projectId, (doc) => [...doc.orientChecks].reverse(), []),
    async getOrientCheck(userId, checkId) {
      for (const doc of await backend.list(userId)) {
        const check = doc.orientChecks.find((row) => row.id === checkId);
        if (check) return check;
      }
      return null;
    },
    insertOrientCheck: (check) =>
      change(check.userId, check.projectId, (doc) => {
        const created: OrientCheck = {
          ...check,
          id: randomUUID(),
          createdAt: now(),
        };
        doc.orientChecks.push(created);
        return created;
      }),
    async gradeOrientCheck(userId, checkId, result) {
      const projectId = await owner(
        userId,
        (doc) => doc.orientChecks.some((row) => row.id === checkId),
        "Quiz not found.",
      );
      return change(userId, projectId, (doc) => {
        const check = doc.orientChecks.find((row) => row.id === checkId);
        if (!check) throw new Error("Quiz not found.");
        return Object.assign(check, result);
      });
    },

    listDecisions: (userId, projectId) =>
      read(userId, projectId, (doc) => doc.decisions, []),
    insertDecision: (decision) =>
      change(decision.userId, decision.projectId, (doc) => {
        const created: Decision = {
          ...decision,
          id: randomUUID(),
          createdAt: now(),
        };
        doc.decisions.push(created);
        return created;
      }),

    listRecentMessages: (userId, projectId, limit) =>
      read(userId, projectId, (doc) => doc.messages.slice(-limit), []),
    insertMessage: (message) =>
      change(message.userId, message.projectId, (doc) => {
        const created: ChatMessage = {
          ...message,
          id: randomUUID(),
          createdAt: now(),
        };
        doc.messages.push(created);
        return created;
      }),
    countMessages: (userId, projectId) =>
      read(userId, projectId, (doc) => doc.messages.length, 0),

    latestSummary: (userId, projectId) =>
      read<Summary | null>(
        userId,
        projectId,
        (doc) => doc.summaries.at(-1) ?? null,
        null,
      ),
    insertSummary: (summary) =>
      change(summary.userId, summary.projectId, (doc) => {
        const created: Summary = {
          ...summary,
          id: randomUUID(),
          createdAt: now(),
        };
        doc.summaries.push(created);
        return created;
      }),

    listPendingPatches: (userId, projectId) =>
      read(
        userId,
        projectId,
        (doc) => doc.patches.filter((row) => row.status === "pending"),
        [],
      ),
    insertPatch: (patch) =>
      change(patch.userId, patch.projectId, (doc) => {
        const created: ProposedPatch = {
          ...patch,
          id: randomUUID(),
          status: "pending",
          createdAt: now(),
        };
        doc.patches.push(created);
        return created;
      }),
    async getPatch(userId, patchId) {
      for (const doc of await backend.list(userId)) {
        const patch = doc.patches.find((row) => row.id === patchId);
        if (patch) return patch;
      }
      return null;
    },
    async setPatchStatus(userId, patchId, status) {
      const projectId = await owner(
        userId,
        (doc) => doc.patches.some((row) => row.id === patchId),
        "Suggestion not found.",
      );
      return change(userId, projectId, (doc) => {
        const patch = doc.patches.find((row) => row.id === patchId);
        if (!patch) throw new Error("Suggestion not found.");
        patch.status = status;
        return patch;
      });
    },
  };
}

/** Reads and writes `primary`; uses `overflow` when a project can't go there. */
export function withOverflow(
  primary: DocBackend,
  overflow: DocBackend,
  onPrimaryInsertFailed: (error: unknown) => void,
): DocBackend {
  return {
    async list(userId) {
      const [main, extra] = await Promise.all([
        primary.list(userId),
        overflow.list(userId),
      ]);
      return [...main, ...extra].sort((a, b) =>
        b.project.updatedAt.localeCompare(a.project.updatedAt),
      );
    },
    async load(userId, projectId) {
      return (
        (await overflow.load(userId, projectId)) ??
        (await primary.load(userId, projectId))
      );
    },
    async insert(doc) {
      try {
        await primary.insert(doc);
      } catch (error) {
        onPrimaryInsertFailed(error);
        await overflow.insert(doc);
      }
    },
    async mutate(userId, projectId, change) {
      return (
        (await overflow.mutate(userId, projectId, change)) ??
        (await primary.mutate(userId, projectId, change))
      );
    },
    async remove(userId, projectId) {
      if (await overflow.load(userId, projectId)) {
        await overflow.remove(userId, projectId);
      } else {
        await primary.remove(userId, projectId);
      }
    },
    getProfile: (userId) => primary.getProfile(userId),
    saveProfile: (profile) => primary.saveProfile(profile),
  };
}
