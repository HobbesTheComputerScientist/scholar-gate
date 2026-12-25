import fs from "node:fs";
import path from "node:path";

import type { DocBackend, ProjectDoc } from "@/lib/db/doc-repo";
import { projectStateSchema } from "@/lib/db/schema";
import { emptyProjectState, type Profile } from "@/lib/db/types";

/**
 * On-disk store for guests, local accounts, and offline work. One JSON file
 * (git-ignored), loaded once and rewritten atomically after every change, so
 * restarting the server keeps everyone's work. On a read-only host the data
 * stays in memory instead.
 */

export type LocalUser = {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string;
  /** Started without an account; can be moved into one later. */
  guest?: boolean;
};

type StoreFile = {
  version: 1;
  users: Record<string, LocalUser>;
  profiles: Record<string, Profile>;
  docs: Record<string, ProjectDoc>;
};

const globalForStore = globalThis as typeof globalThis & {
  __researchCoachLocal?: { file: string; data: StoreFile; readOnly: boolean };
};

function storeFile(): string {
  const dir = process.env.RESEARCH_COACH_DATA_DIR?.trim();
  return path.join(
    dir || path.join(/* turbopackIgnore: true */ process.cwd(), ".data"),
    "store.json",
  );
}

/** Projects saved by an older version get defaults for newer fields. */
function upgrade(state: ProjectDoc["project"]["state"]) {
  const parsed = projectStateSchema.safeParse(state);
  return parsed.success ? parsed.data : { ...emptyProjectState(), ...state };
}

function readFile(file: string): StoreFile {
  const empty: StoreFile = { version: 1, users: {}, profiles: {}, docs: {} };
  let raw: string;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch {
    return empty;
  }
  try {
    const data: StoreFile = { ...empty, ...(JSON.parse(raw) as Partial<StoreFile>), version: 1 };
    for (const doc of Object.values(data.docs)) doc.project.state = upgrade(doc.project.state);
    return data;
  } catch {
    // Never overwrite data we could not read; keep it for recovery.
    const backup = `${file}.unreadable-${Date.now()}`;
    fs.renameSync(file, backup);
    console.error(`[db] ${file} was not valid JSON; moved it to ${backup}.`);
    return empty;
  }
}

function store() {
  const file = storeFile();
  if (globalForStore.__researchCoachLocal?.file !== file) {
    globalForStore.__researchCoachLocal = {
      file,
      data: readFile(file),
      readOnly: Boolean(process.env.VERCEL),
    };
  }
  return globalForStore.__researchCoachLocal!;
}

function save() {
  const current = store();
  if (current.readOnly) return;
  try {
    fs.mkdirSync(path.dirname(current.file), { recursive: true });
    const temp = `${current.file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(current.data), { mode: 0o600 });
    fs.renameSync(temp, current.file);
  } catch (error) {
    current.readOnly = true;
    console.warn("[db] Can't write to disk; keeping local data in memory.", error);
  }
}

/** Forget the loaded copy so the next access re-reads the file (tests). */
export function reloadLocalStore() {
  globalForStore.__researchCoachLocal = undefined;
}

export const localUsers = {
  get: (id: string): LocalUser | null => store().data.users[id] ?? null,
  findByEmail: (email: string): LocalUser | null =>
    Object.values(store().data.users).find(
      (user) => !user.guest && user.email === email,
    ) ?? null,
  add(user: LocalUser) {
    store().data.users[user.id] = user;
    save();
  },
  remove(id: string) {
    delete store().data.users[id];
    delete store().data.profiles[id];
    save();
  },
};

const copy = <T>(value: T): T => structuredClone(value);

export const localBackend: DocBackend = {
  async list(userId) {
    return Object.values(store().data.docs)
      .filter((doc) => doc.project.userId === userId)
      .sort((a, b) => b.project.updatedAt.localeCompare(a.project.updatedAt))
      .map(copy);
  },
  async load(userId, projectId) {
    const doc = store().data.docs[projectId];
    return doc?.project.userId === userId ? copy(doc) : null;
  },
  async insert(doc) {
    store().data.docs[doc.project.id] = copy(doc);
    save();
  },
  async mutate(userId, projectId, change) {
    // No await in here, so concurrent requests cannot interleave.
    const { docs } = store().data;
    if (docs[projectId]?.project.userId !== userId) return null;
    const draft = copy(docs[projectId]);
    const result = copy(change(draft));
    docs[projectId] = draft;
    save();
    return { result };
  },
  async remove(userId, projectId) {
    if (store().data.docs[projectId]?.project.userId !== userId) return;
    delete store().data.docs[projectId];
    save();
  },
  async getProfile(userId) {
    return store().data.profiles[userId] ?? null;
  },
  async saveProfile(profile) {
    store().data.profiles[profile.id] = profile;
    save();
  },
};

/** Removes and returns a user's local projects in one step (no double moves). */
export function takeLocalProjects(userId: string): ProjectDoc[] {
  const { docs } = store().data;
  const taken = Object.values(docs).filter(
    (doc) => doc.project.userId === userId,
  );
  if (taken.length === 0) return [];
  for (const doc of taken) delete docs[doc.project.id];
  save();
  return taken;
}
